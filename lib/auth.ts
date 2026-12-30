import { cookies } from "next/headers";
import { connection } from "next/server";
import type { StorageMode } from "./db/types";
import {
  getAdminAllowedEmails,
  getExpectedCronSecret,
  getExpectedIngestApiKey,
  getPublicReadEnabled,
  getStorageMode,
  isSupabaseConfigured,
  safeCompareSecret,
} from "./env";
import {
  LOCAL_SESSION_COOKIE_NAME,
  verifyLocalSessionToken,
} from "./local-auth";
import { createSupabaseServerClient } from "./supabase/server";

/**
 * 权限控制与接口鉴权模块（同时支持 local 零配置模式与 supabase 云端模式）
 *
 * 访问策略：
 * 1. 前台价格总览 / 详情页：
 *    - PUBLIC_READ_ENABLED=false（默认）：必须登录后才可查看。
 *    - PUBLIC_READ_ENABLED=true：允许未登录只读浏览。
 * 2. 管理后台页面（/admin）及全部写接口（/api/admin/*）：
 *    - 无论 PUBLIC_READ_ENABLED 取何值，始终强制校验已登录管理员。
 * 3. local 模式：跳过 Supabase Auth，校验本地签名 Cookie（spm_local_session）。
 * 4. supabase 模式：校验 Supabase Auth 会话（及可选 ADMIN_ALLOWED_EMAILS 白名单）。
 */

export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthState {
  storageMode: StorageMode;
  user: AuthUser | null;
  isAuthorizedAdmin: boolean;
  canRead: boolean;
  isPublicReadMode: boolean;
  storageReady: boolean;
}

function isEmailAllowed(email: string | undefined): boolean {
  const allowlist = getAdminAllowedEmails();
  if (allowlist.length === 0) return true;
  if (!email) return false;
  return allowlist.includes(email.trim().toLowerCase());
}

/**
 * 获取当前请求会话的登录态与可读/可管理权限
 */
export async function getAuthState(): Promise<AuthState> {
  await connection();
  const storageMode = getStorageMode();
  const isPublicReadMode = getPublicReadEnabled();

  // ---------------- LOCAL 模式：本地签名 Cookie 鉴权 ----------------
  if (storageMode === "local") {
    const cookieStore = await cookies();
    const token = cookieStore.get(LOCAL_SESSION_COOKIE_NAME)?.value;
    const session = verifyLocalSessionToken(token);

    if (!session) {
      return {
        storageMode: "local",
        user: null,
        isAuthorizedAdmin: false,
        canRead: isPublicReadMode,
        isPublicReadMode,
        storageReady: true,
      };
    }

    return {
      storageMode: "local",
      user: { id: "local-admin", email: session.username },
      isAuthorizedAdmin: true,
      canRead: true,
      isPublicReadMode,
      storageReady: true,
    };
  }

  // ---------------- SUPABASE 模式：Supabase Auth 鉴权 ----------------
  if (!isSupabaseConfigured()) {
    return {
      storageMode: "supabase",
      user: null,
      isAuthorizedAdmin: false,
      canRead: isPublicReadMode,
      isPublicReadMode,
      storageReady: false,
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return {
        storageMode: "supabase",
        user: null,
        isAuthorizedAdmin: false,
        canRead: isPublicReadMode,
        isPublicReadMode,
        storageReady: true,
      };
    }

    const authorized = isEmailAllowed(user.email);
    return {
      storageMode: "supabase",
      user: { id: user.id, email: user.email ?? user.id },
      isAuthorizedAdmin: authorized,
      canRead: authorized || isPublicReadMode,
      isPublicReadMode,
      storageReady: true,
    };
  } catch {
    return {
      storageMode: "supabase",
      user: null,
      isAuthorizedAdmin: false,
      canRead: isPublicReadMode,
      isPublicReadMode,
      storageReady: true,
    };
  }
}

/**
 * 强鉴权校验：用于管理后台和所有写接口（始终强制校验）
 */
export async function requireAdminUser(): Promise<
  | { ok: true; user: AuthUser }
  | { ok: false; status: 401 | 403 | 503; error: string }
> {
  const state = await getAuthState();

  if (!state.storageReady) {
    return {
      ok: false,
      status: 503,
      error: "Supabase 尚未配置，请先在 .env.local 中填写 Supabase 连接信息，或切换 STORAGE_MODE=local。",
    };
  }

  if (!state.user) {
    return {
      ok: false,
      status: 401,
      error: "未登录，请先使用管理员账号登录后再操作。",
    };
  }

  if (!state.isAuthorizedAdmin) {
    return {
      ok: false,
      status: 403,
      error: "当前账号不在管理员邮箱白名单（ADMIN_ALLOWED_EMAILS）内。",
    };
  }

  return { ok: true, user: state.user };
}

/**
 * 校验实体卡带采集上报请求头：x-api-key
 */
export function verifyIngestApiKey(request: Request): {
  ok: boolean;
  error?: string;
} {
  const expected = getExpectedIngestApiKey();
  if (!expected) {
    return {
      ok: false,
      error: "服务端未配置 INGEST_API_KEY 环境变量",
    };
  }

  const provided = request.headers.get("x-api-key")?.trim();
  if (!safeCompareSecret(provided, expected)) {
    return {
      ok: false,
      error: "无效的 x-api-key",
    };
  }

  return { ok: true };
}

/**
 * 校验数字版同步定时任务请求头：Authorization: Bearer <CRON_SECRET>
 */
export function verifyCronSecret(request: Request): {
  ok: boolean;
  error?: string;
} {
  const expected = getExpectedCronSecret();
  if (!expected) {
    return {
      ok: false,
      error: "服务端未配置 CRON_SECRET 环境变量",
    };
  }

  const authHeader = request.headers.get("authorization")?.trim() ?? "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();

  if (!safeCompareSecret(token, expected)) {
    return {
      ok: false,
      error: "无效的 Authorization Bearer CRON_SECRET",
    };
  }

  return { ok: true };
}

import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

/**
 * 服务端带用户 Cookie 会话的 Supabase 客户端（遵循数据库 RLS 策略）
 * 适用于管理后台操作、登录态校验与已登录用户的常规查询。
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "缺少 NEXT_PUBLIC_SUPABASE_URL 或 NEXT_PUBLIC_SUPABASE_ANON_KEY 环境变量。"
    );
  }

  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // 在 Server Component 渲染阶段可能无法写入响应 Cookie，
          // 由根级 proxy.ts 负责自动刷新会话 Cookie。
        }
      },
    },
  });
}

/**
 * 服务端管理员客户端（使用 SUPABASE_SERVICE_ROLE_KEY，绕过 RLS）
 * 仅允许在可信服务端模块调用：
 * - POST /api/ingest/physical（校验 x-api-key 后）
 * - POST /api/cron/sync-digital（校验 CRON_SECRET 或管理员身份后）
 * - PUBLIC_READ_ENABLED=true 时的公开只读聚合查询（严格仅读取非敏感价格视图）
 */
export function createSupabaseAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "缺少 NEXT_PUBLIC_SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY 环境变量。"
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

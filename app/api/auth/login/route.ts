import { NextResponse } from "next/server";
import { z } from "zod";
import { isLocalMode } from "@/lib/env";
import {
  createLocalSessionToken,
  LOCAL_SESSION_COOKIE_NAME,
  LOCAL_SESSION_TTL_SECONDS,
  verifyLocalAdminCredentials,
} from "@/lib/local-auth";

/**
 * 本地零配置模式登录接口
 * POST /api/auth/login
 * 仅在 STORAGE_MODE=local 时启用；校验环境变量 LOCAL_ADMIN_USERNAME / LOCAL_ADMIN_PASSWORD 并下发签名 HttpOnly Cookie。
 */

const loginBodySchema = z.object({
  username: z.string().trim().min(1, "请输入账号"),
  password: z.string().min(1, "请输入密码"),
});

export async function POST(request: Request) {
  if (!isLocalMode()) {
    return NextResponse.json(
      {
        ok: false,
        error: "当前运行在 Supabase 云端模式，请使用 Supabase Auth 登录。",
      },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "请求体必须为合法 JSON" },
      { status: 400 }
    );
  }

  const parsed = loginBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "参数不完整" },
      { status: 400 }
    );
  }

  const { username, password } = parsed.data;
  if (!verifyLocalAdminCredentials(username, password)) {
    return NextResponse.json(
      {
        ok: false,
        error: "账号或密码错误（默认账号密码见 .env.example 中的 LOCAL_ADMIN_USERNAME / LOCAL_ADMIN_PASSWORD）。",
      },
      { status: 401 }
    );
  }

  const token = createLocalSessionToken(username);
  const response = NextResponse.json({
    ok: true,
    user: { id: "local-admin", email: username },
  });

  response.cookies.set(LOCAL_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: LOCAL_SESSION_TTL_SECONDS,
    secure: request.url.startsWith("https://"),
  });

  return response;
}

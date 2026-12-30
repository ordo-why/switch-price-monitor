import { NextResponse } from "next/server";
import { isLocalMode, isSupabaseConfigured } from "@/lib/env";
import { LOCAL_SESSION_COOKIE_NAME } from "@/lib/local-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * 退出登录接口（兼容 local 与 supabase 两种认证模式）
 * POST /api/auth/logout
 */
export async function POST() {
  const response = NextResponse.json({ ok: true });

  if (isLocalMode()) {
    response.cookies.set(LOCAL_SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  }

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }

  return response;
}

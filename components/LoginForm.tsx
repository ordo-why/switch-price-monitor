"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AlertCircle, ArrowLeft, HardDrive, Lock } from "lucide-react";
import type { StorageMode } from "@/lib/db/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface LoginFormProps {
  nextPath: string;
  storageMode: StorageMode;
  isPublicReadMode: boolean;
  storageReady: boolean;
}

export function LoginForm({
  nextPath,
  storageMode,
  isPublicReadMode,
  storageReady,
}: LoginFormProps) {
  const router = useRouter();
  const isLocal = storageMode === "local";

  const [account, setAccount] = useState(isLocal ? "admin" : "");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!storageReady) {
      setError("请先在 .env.local 中配置 Supabase 连接参数，或将 STORAGE_MODE 设为 local。");
      return;
    }

    setLoading(true);
    try {
      if (isLocal) {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: account.trim(),
            password,
          }),
        });
        const json = (await res.json()) as { ok: boolean; error?: string };
        if (!res.ok || !json.ok) {
          setError(json.error || "本地登录验证失败");
          return;
        }
      } else {
        const supabase = createSupabaseBrowserClient();
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: account.trim(),
          password,
        });

        if (signInError) {
          setError(
            signInError.message === "Invalid login credentials"
              ? "邮箱或密码错误，请检查 Supabase Auth 中创建的管理员账号。"
              : signInError.message
          );
          return;
        }
      }

      const safeNext =
        nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
      router.push(safeNext);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败，请稍后重试。");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-md flex-col px-4 py-14 sm:px-6">
      <div className="surface-card rounded-2xl p-6 sm:p-8">
        <div className="flex items-center justify-between gap-2">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#fef2f2] text-[#e60012]">
            <Lock className="h-5 w-5" />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e2db] bg-[#faf9f6] px-3 py-1 text-xs font-semibold text-[#57534e]">
            <HardDrive className="h-3.5 w-3.5 text-[#0e7490]" />
            {isLocal ? "本地零配置模式 (JSON)" : "云端模式 (Supabase)"}
          </span>
        </div>

        <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#18181b]">
          登录 Switch 史低监控
        </h1>
        <p className="mt-1.5 text-sm text-[#57534e]">
          {isLocal
            ? "当前为本地存储模式，无需外部数据库。请输入本地管理员账号与密码（默认配置见 .env.example）。"
            : "使用 Supabase Auth 个人管理员账号登录。后台增删改与黑名单维护始终强制鉴权。"}
        </p>

        {!storageReady && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              当前为 Supabase 模式但未配置连接参数。请在{" "}
              <code className="font-mono">.env.local</code> 填写 Supabase 配置，或设{" "}
              <code className="font-mono">STORAGE_MODE=local</code>。
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-[#fecaca] bg-[#fef2f2] p-3 text-xs font-medium text-[#991b1b]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="login-account"
              className="block text-xs font-semibold text-[#44403c]"
            >
              {isLocal ? "本地管理员账号" : "管理员邮箱"}
            </label>
            <input
              id="login-account"
              type={isLocal ? "text" : "email"}
              required
              autoComplete={isLocal ? "username" : "email"}
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              placeholder={isLocal ? "admin" : "admin@example.com"}
              className="mt-1.5 w-full rounded-xl border border-[#e5e2db] bg-white px-3.5 py-2.5 text-sm text-[#18181b] placeholder:text-[#a8a29e] focus:border-[#18181b] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold text-[#44403c]"
            >
              密码
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isLocal ? "输入本地登录密码（详见 .env.example）" : "输入登录密码"}
              className="mt-1.5 w-full rounded-xl border border-[#e5e2db] bg-white px-3.5 py-2.5 text-sm text-[#18181b] placeholder:text-[#a8a29e] focus:border-[#18181b] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            id="login-submit-button"
            disabled={loading || !storageReady}
            className="w-full cursor-pointer rounded-xl bg-[#e60012] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#c4000f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "登录验证中..." : "登录进入监控系统"}
          </button>
        </form>

        <div className="mt-6 border-t border-[#efede7] pt-4 text-xs text-[#78716c] space-y-1.5">
          {isLocal && (
            <p>
              可在 <code className="font-mono">.env.local</code> 中通过{" "}
              <code className="font-mono">LOCAL_ADMIN_USERNAME</code> /{" "}
              <code className="font-mono">LOCAL_ADMIN_PASSWORD</code> 自定义本地登录凭证。
            </p>
          )}
          {isPublicReadMode ? (
            <Link
              href="/"
              className="inline-flex items-center gap-1 font-medium text-[#18181b] hover:text-[#e60012]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              当前已开启公开只读，返回价格总览
            </Link>
          ) : (
            <p>
              当前为私密模式（<code className="font-mono">PUBLIC_READ_ENABLED=false</code>
              ），如需开放匿名只读请在 <code className="font-mono">.env.local</code> 中切换。
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Cloud,
  HardDrive,
  LogIn,
  LogOut,
  ShieldCheck,
  SlidersHorizontal,
  TrendingDown,
} from "lucide-react";
import type { StorageMode } from "@/lib/db/types";

interface HeaderNavProps {
  storageMode: StorageMode;
  userEmail: string | null;
  isAuthorizedAdmin: boolean;
  isPublicReadMode: boolean;
}

export function HeaderNav({
  storageMode,
  userEmail,
  isAuthorizedAdmin,
  isPublicReadMode,
}: HeaderNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const isOverview = pathname === "/" || pathname.startsWith("/games/");
  const isAdmin = pathname.startsWith("/admin");

  return (
    <header className="sticky top-0 z-40 border-b border-[#e5e2db] bg-white/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            id="brand-home-link"
            className="flex items-center gap-3 group"
          >
            <span
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e60012] text-white shadow-sm transition-transform duration-150 group-hover:scale-105"
              aria-hidden="true"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect x="4" y="4" width="6.5" height="16" rx="3" />
                <circle cx="7.25" cy="9" r="1.2" fill="currentColor" stroke="none" />
                <rect
                  x="13.5"
                  y="4"
                  width="6.5"
                  height="16"
                  rx="3"
                  fill="currentColor"
                />
                <circle cx="16.75" cy="14.5" r="1.2" fill="#e60012" stroke="none" />
              </svg>
            </span>
            <div className="leading-tight">
              <div className="text-[15px] font-bold tracking-tight text-[#18181b]">
                Switch 史低监控
              </div>
              <div className="hidden text-[11px] font-medium text-[#78716c] sm:block">
                拼多多百亿补贴实体 · eShop 多区服比价
              </div>
            </div>
          </Link>

          <nav className="flex items-center gap-1" aria-label="主导航">
            <Link
              href="/"
              id="nav-overview-link"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                isOverview
                  ? "bg-[#f1efe9] text-[#18181b]"
                  : "text-[#57534e] hover:bg-[#f6f5f2] hover:text-[#18181b]"
              }`}
            >
              <TrendingDown className="h-4 w-4" />
              价格总览
            </Link>
            <Link
              href="/admin"
              id="nav-admin-link"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                isAdmin
                  ? "bg-[#f1efe9] text-[#18181b]"
                  : "text-[#57534e] hover:bg-[#f6f5f2] hover:text-[#18181b]"
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              管理后台
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            title={
              storageMode === "local"
                ? "当前使用本地 JSON 持久化（data/switch-monitor.json）"
                : "当前使用 Supabase 云端数据库"
            }
            className="hidden items-center gap-1 rounded-full border border-[#e5e2db] bg-[#faf9f6] px-2.5 py-1 text-[11px] font-semibold text-[#57534e] lg:inline-flex"
          >
            {storageMode === "local" ? (
              <>
                <HardDrive className="h-3 w-3 text-[#0e7490]" />
                本地存储
              </>
            ) : (
              <>
                <Cloud className="h-3 w-3 text-[#15803d]" />
                Supabase
              </>
            )}
          </span>

          {isPublicReadMode && !userEmail && (
            <span className="hidden items-center gap-1 rounded-full border border-[#e5e2db] bg-[#f6f5f2] px-2.5 py-1 text-xs font-medium text-[#57534e] md:inline-flex">
              公开只读模式
            </span>
          )}

          {userEmail ? (
            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-full border border-[#e5e2db] bg-[#f6f5f2] px-3 py-1 text-xs font-medium text-[#57534e] sm:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5 text-[#15803d]" />
                <span className="max-w-[160px] truncate">
                  {userEmail}
                  {!isAuthorizedAdmin ? "（非管理员）" : ""}
                </span>
              </span>
              <button
                type="button"
                id="logout-button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#e5e2db] bg-white px-3 py-1.5 text-xs font-medium text-[#18181b] transition-colors hover:bg-[#f6f5f2] disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                {loggingOut ? "退出中..." : "退出"}
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              id="header-login-link"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#18181b] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#27272a]"
            >
              <LogIn className="h-3.5 w-3.5" />
              登录后台
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

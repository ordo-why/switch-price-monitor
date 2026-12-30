import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { SiteHeader, SiteHeaderFallback } from "@/components/SiteHeader";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "任天堂 Switch 史低价格监控 | 拼多多百亿补贴实体 + eShop 多区服比价",
    template: "%s | Switch 史低监控",
  },
  description:
    "实时监控拼多多百亿补贴全新任天堂 Switch 实体卡带与 Nintendo eShop 多区服数字版折合人民币价格，自动防二手配件误报并在刷新史低时发送邮件提醒。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="zh-CN"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#f6f5f2] text-[#18181b]">
        <Suspense fallback={<SiteHeaderFallback />}>
          <SiteHeader />
        </Suspense>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-[#e5e2db] bg-white/70 py-6 text-center text-xs text-[#78716c]">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>Switch 最低价监控系统 v1 · 实体卡带防误报清洗 &amp; eShop 多区服汇率换算</span>
            <span className="font-mono text-[11px] text-[#a8a29e]">
              Next.js App Router · Supabase · Recharts
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}

import crypto from "node:crypto";
import type { StorageMode } from "./db/types";
import type { MailProvider } from "./types";

/**
 * 环境变量统一读取与校验工具
 *
 * 模式说明：
 * - STORAGE_MODE=local（默认）：零配置本地模式，读写 data/switch-monitor.json 并使用本地账号密码登录。
 * - STORAGE_MODE=supabase：云端模式，连接 Supabase PostgreSQL + Supabase Auth，严格要求配置密钥。
 */

export const LOCAL_DEFAULT_USERNAME = "admin";
export const LOCAL_DEFAULT_PASSWORD = "switch123456";
export const LOCAL_DEFAULT_INGEST_KEY = "dev-local-ingest-key";
export const LOCAL_DEFAULT_CRON_SECRET = "dev-local-cron-secret";

export function getStorageMode(): StorageMode {
  const raw = (process.env.STORAGE_MODE ?? "local").trim().toLowerCase();
  return raw === "supabase" ? "supabase" : "local";
}

export function isLocalMode(): boolean {
  return getStorageMode() === "local";
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function isSupabaseAdminConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

/** 当前存储后端是否已就绪（local 模式始终零配置就绪） */
export function isStorageReady(): boolean {
  if (isLocalMode()) return true;
  return isSupabaseConfigured();
}

export function isAdminStorageReady(): boolean {
  if (isLocalMode()) return true;
  return isSupabaseAdminConfigured();
}

export function getLocalAdminCredentials(): {
  username: string;
  password: string;
  sessionSecret: string;
} {
  return {
    username: process.env.LOCAL_ADMIN_USERNAME?.trim() || LOCAL_DEFAULT_USERNAME,
    password: process.env.LOCAL_ADMIN_PASSWORD || LOCAL_DEFAULT_PASSWORD,
    sessionSecret:
      process.env.LOCAL_AUTH_SECRET?.trim() ||
      "local-dev-switch-monitor-session-secret",
  };
}

export function getExpectedIngestApiKey(): string | null {
  const configured = process.env.INGEST_API_KEY?.trim();
  if (configured) return configured;
  return isLocalMode() ? LOCAL_DEFAULT_INGEST_KEY : null;
}

export function getExpectedCronSecret(): string | null {
  const configured = process.env.CRON_SECRET?.trim();
  if (configured) return configured;
  return isLocalMode() ? LOCAL_DEFAULT_CRON_SECRET : null;
}

export function getPublicReadEnabled(): boolean {
  return (process.env.PUBLIC_READ_ENABLED ?? "false").toLowerCase() === "true";
}

export function getAppUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
}

export function getAdminAllowedEmails(): string[] {
  const raw = process.env.ADMIN_ALLOWED_EMAILS ?? "";
  return raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function getMailProvider(): MailProvider {
  const raw = (process.env.MAIL_PROVIDER ?? "resend").trim().toLowerCase();
  return raw === "smtp" ? "smtp" : "resend";
}

export function getAlertCooldownHours(): number {
  const parsed = Number(process.env.ALERT_COOLDOWN_HOURS ?? "24");
  if (!Number.isFinite(parsed) || parsed < 0) return 24;
  return parsed;
}

export function getEshopRegions(): string[] {
  const raw = process.env.ESHOP_REGIONS ?? "HK,JP,US,MX,AU";
  const list = raw
    .split(",")
    .map((r) => r.trim().toUpperCase())
    .filter(Boolean);
  return list.length > 0 ? list : ["HK", "JP", "US", "MX", "AU"];
}

export function isEshopMockForced(): boolean {
  return (process.env.ESHOP_USE_MOCK ?? "false").toLowerCase() === "true";
}

export function getFxApiUrl(): string {
  return (
    process.env.FX_API_URL?.trim() || "https://open.er-api.com/v6/latest/CNY"
  );
}

/**
 * 常量时间密钥比对，防止时序侧信道攻击
 */
export function safeCompareSecret(
  provided: string | null | undefined,
  expected: string | null | undefined
): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

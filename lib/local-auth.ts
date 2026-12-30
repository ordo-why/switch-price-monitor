import crypto from "node:crypto";
import { getLocalAdminCredentials, safeCompareSecret } from "./env";

/**
 * 本地零配置模式的简单账号密码与签名 Cookie 会话工具
 * 仅在 STORAGE_MODE=local 时生效；使用 HMAC-SHA256 签名防伪造。
 */

export const LOCAL_SESSION_COOKIE_NAME = "spm_local_session";
export const LOCAL_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 天

interface LocalSessionPayload {
  sub: string;
  exp: number;
}

function signPayload(encodedPayload: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("hex");
}

export function verifyLocalAdminCredentials(
  username: string,
  password: string
): boolean {
  const creds = getLocalAdminCredentials();
  const userMatch = safeCompareSecret(username.trim(), creds.username);
  const passMatch = safeCompareSecret(password, creds.password);
  return userMatch && passMatch;
}

export function createLocalSessionToken(
  username: string,
  ttlSeconds = LOCAL_SESSION_TTL_SECONDS
): string {
  const { sessionSecret } = getLocalAdminCredentials();
  const payload: LocalSessionPayload = {
    sub: username,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = signPayload(encoded, sessionSecret);
  return `${encoded}.${sig}`;
}

export function verifyLocalSessionToken(
  token: string | null | undefined
): { username: string } | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const { sessionSecret } = getLocalAdminCredentials();
  const expectedSig = signPayload(encoded, sessionSecret);
  if (!safeCompareSecret(providedSig, expectedSig)) {
    return null;
  }

  try {
    const raw = Buffer.from(encoded, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as Partial<LocalSessionPayload>;
    if (
      typeof parsed.sub !== "string" ||
      !parsed.sub ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return { username: parsed.sub };
  } catch {
    return null;
  }
}

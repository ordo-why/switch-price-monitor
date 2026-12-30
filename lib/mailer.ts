import nodemailer from "nodemailer";
import { Resend } from "resend";
import { getAppUrl, getMailProvider } from "./env";
import type { MailSendResult, PriceAlertPayload } from "./types";

/**
 * 低价邮件提醒模块（Resend + SMTP/Nodemailer 双驱动 + 自动 Mock 降级）
 *
 * 切换方式：通过环境变量 MAIL_PROVIDER=resend|smtp 一键切换。
 * 容错策略：若当前所选驱动缺少真实凭证或未填写 ALERT_TO_EMAIL，自动降级为 Mock 模式
 *          （仅在服务端控制台打印结构化通知），不阻塞采集与同步主流程。
 */

interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

interface MailDriver {
  readonly channel: "resend" | "smtp" | "mock";
  isConfigured(): boolean;
  send(to: string, from: string, email: RenderedEmail): Promise<MailSendResult>;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildAlertEmail(payload: PriceAlertPayload): RenderedEmail {
  const channelLabel =
    payload.format === "physical"
      ? "拼多多百亿补贴 · 全新实体卡带"
      : `Nintendo eShop · 数字版（${payload.region} 区）`;

  const dropAmount = Math.max(
    0,
    Math.round((payload.previousLowCny - payload.newLowCny) * 100) / 100
  );
  const dropPercent =
    payload.previousLowCny > 0
      ? ((dropAmount / payload.previousLowCny) * 100).toFixed(1)
      : "0.0";

  const detailUrl = `${getAppUrl()}/games/${payload.gameId}`;
  const subject = `[史低提醒] 《${payload.gameTitleZh}》${
    payload.format === "physical" ? "实体卡带" : `${payload.region}区数字版`
  } 降至 ¥${payload.newLowCny.toFixed(2)}（原史低 ¥${payload.previousLowCny.toFixed(2)}）`;

  const text = [
    `任天堂 Switch 史低价格提醒`,
    `========================================`,
    `游戏名称：${payload.gameTitleZh} (${payload.gameTitleEn})`,
    `监控渠道：${channelLabel}`,
    `最新低价：¥${payload.newLowCny.toFixed(2)}`,
    `原历史低价：¥${payload.previousLowCny.toFixed(2)}（再降 ¥${dropAmount.toFixed(2)} / -${dropPercent}%）`,
    `商品标题：${payload.itemTitle}`,
    payload.shopName ? `来源店铺：${payload.shopName}` : null,
    `采集时间：${payload.capturedAt}`,
    payload.productUrl ? `直达链接：${payload.productUrl}` : null,
    `走势看板：${detailUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  const html = `
<!DOCTYPE html>
<html lang="zh-CN">
<body style="margin:0;padding:24px;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Microsoft YaHei',sans-serif;color:#111827;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb;">
    <div style="background:#e60012;color:#ffffff;padding:20px 24px;">
      <div style="font-size:12px;letter-spacing:0.08em;opacity:0.9;">SWITCH LOW PRICE ALERT</div>
      <h1 style="margin:6px 0 0;font-size:20px;line-height:1.35;">《${escapeHtml(payload.gameTitleZh)}》刷新历史最低价</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 16px;font-size:14px;color:#4b5563;">${escapeHtml(channelLabel)}</p>
      <div style="display:flex;gap:16px;background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:16px;margin-bottom:20px;">
        <div>
          <div style="font-size:12px;color:#991b1b;">最新史低价</div>
          <div style="font-size:28px;font-weight:700;color:#dc2626;margin-top:2px;">¥${payload.newLowCny.toFixed(2)}</div>
        </div>
        <div style="border-left:1px solid #fecaca;padding-left:16px;">
          <div style="font-size:12px;color:#6b7280;">原历史最低</div>
          <div style="font-size:16px;color:#6b7280;text-decoration:line-through;margin-top:4px;">¥${payload.previousLowCny.toFixed(2)}</div>
          <div style="font-size:12px;color:#15803d;font-weight:600;margin-top:2px;">再降 ¥${dropAmount.toFixed(2)} (-${dropPercent}%)</div>
        </div>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;color:#374151;margin-bottom:20px;">
        <tr><td style="padding:6px 0;color:#6b7280;width:84px;">商品标题</td><td style="padding:6px 0;">${escapeHtml(payload.itemTitle)}</td></tr>
        ${
          payload.shopName
            ? `<tr><td style="padding:6px 0;color:#6b7280;">店铺/来源</td><td style="padding:6px 0;">${escapeHtml(payload.shopName)}</td></tr>`
            : ""
        }
        <tr><td style="padding:6px 0;color:#6b7280;">采集时间</td><td style="padding:6px 0;">${escapeHtml(payload.capturedAt)}</td></tr>
      </table>
      <div style="display:flex;gap:12px;">
        ${
          payload.productUrl
            ? `<a href="${escapeHtml(payload.productUrl)}" style="display:inline-block;background:#e60012;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:13px;font-weight:600;">前往商品页</a>`
            : ""
        }
        <a href="${escapeHtml(detailUrl)}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:13px;font-weight:600;">查看历史走势</a>
      </div>
    </div>
  </div>
</body>
</html>
`.trim();

  return { subject, text, html };
}

/** Resend 驱动 */
class ResendMailDriver implements MailDriver {
  readonly channel = "resend" as const;

  isConfigured(): boolean {
    return Boolean(process.env.RESEND_API_KEY?.trim());
  }

  async send(
    to: string,
    from: string,
    email: RenderedEmail
  ): Promise<MailSendResult> {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      return {
        channel: "resend",
        status: "failed",
        error: "未配置 RESEND_API_KEY",
      };
    }

    try {
      const resend = new Resend(apiKey);
      const { data, error } = await resend.emails.send({
        from,
        to,
        subject: email.subject,
        text: email.text,
        html: email.html,
      });

      if (error) {
        return {
          channel: "resend",
          status: "failed",
          error: error.message || "Resend 发送返回错误",
        };
      }

      return {
        channel: "resend",
        status: "sent",
        messageId: data?.id,
      };
    } catch (err) {
      return {
        channel: "resend",
        status: "failed",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}

/** SMTP / Nodemailer 驱动 */
class SmtpMailDriver implements MailDriver {
  readonly channel = "smtp" as const;

  isConfigured(): boolean {
    return Boolean(
      process.env.SMTP_HOST?.trim() &&
        process.env.SMTP_USER?.trim() &&
        process.env.SMTP_PASS?.trim()
    );
  }

  async send(
    to: string,
    from: string,
    email: RenderedEmail
  ): Promise<MailSendResult> {
    const host = process.env.SMTP_HOST?.trim();
    const port = Number(process.env.SMTP_PORT ?? "465");
    const secure =
      (process.env.SMTP_SECURE ?? String(port === 465)).toLowerCase() ===
      "true";
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS?.trim();

    if (!host || !user || !pass) {
      return {
        channel: "smtp",
        status: "failed",
        error: "SMTP 配置不完整（需配置 SMTP_HOST / SMTP_USER / SMTP_PASS）",
      };
    }

    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
      });

      const info = await transporter.sendMail({
        from,
        to,
        subject: email.subject,
        text: email.text,
        html: email.html,
      });

      return {
        channel: "smtp",
        status: "sent",
        messageId: info.messageId,
      };
    } catch (err) {
      return {
        channel: "smtp",
        status: "failed",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}

/** 控制台降级 Mock 驱动（未配置密钥时保证主流程顺畅运行） */
class MockMailDriver implements MailDriver {
  readonly channel = "mock" as const;

  isConfigured(): boolean {
    return true;
  }

  async send(
    to: string,
    from: string,
    email: RenderedEmail
  ): Promise<MailSendResult> {
    console.info(
      [
        "",
        "==================== [MAIL MOCK MODE] ====================",
        `From   : ${from}`,
        `To     : ${to || "(未配置 ALERT_TO_EMAIL)"}`,
        `Subject: ${email.subject}`,
        "----------------------------------------------------------",
        email.text,
        "==========================================================",
        "",
      ].join("\n")
    );
    return {
      channel: "mock",
      status: "mocked",
      messageId: `mock-${Date.now()}`,
    };
  }
}

/**
 * 解析当前生效的邮件驱动状态（供管理后台展示当前通道配置）
 */
export function getActiveMailChannelInfo(): {
  configuredProvider: "resend" | "smtp";
  effectiveChannel: "resend" | "smtp" | "mock";
  recipientConfigured: boolean;
} {
  const provider = getMailProvider();
  const recipientConfigured = Boolean(process.env.ALERT_TO_EMAIL?.trim());
  const driver =
    provider === "smtp" ? new SmtpMailDriver() : new ResendMailDriver();

  const effectiveChannel =
    recipientConfigured && driver.isConfigured() ? driver.channel : "mock";

  return {
    configuredProvider: provider,
    effectiveChannel,
    recipientConfigured,
  };
}

/**
 * 发送史低价格提醒邮件
 */
export async function sendLowPriceAlertEmail(
  payload: PriceAlertPayload
): Promise<MailSendResult> {
  const email = buildAlertEmail(payload);
  const provider = getMailProvider();
  const to = process.env.ALERT_TO_EMAIL?.trim() ?? "";
  const from =
    process.env.MAIL_FROM?.trim() ||
    process.env.SMTP_USER?.trim() ||
    "Switch 史低监控 <onboarding@resend.dev>";

  const primaryDriver: MailDriver =
    provider === "smtp" ? new SmtpMailDriver() : new ResendMailDriver();

  if (!to || !primaryDriver.isConfigured()) {
    console.info(
      `[Mailer] 当前驱动 (${provider}) 未配置完整密钥或 ALERT_TO_EMAIL 为空，已自动降级为 Mock 模式。`
    );
    return new MockMailDriver().send(to, from, email);
  }

  return primaryDriver.send(to, from, email);
}

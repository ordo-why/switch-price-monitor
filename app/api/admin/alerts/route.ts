import { connection, NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth";
import { getRepository } from "@/lib/db";
import { getActiveMailChannelInfo } from "@/lib/mailer";

/**
 * 邮件提醒发送日志查询接口
 * GET /api/admin/alerts
 */
export async function GET() {
  await connection();
  const auth = await requireAdminUser();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }

  try {
    const repo = await getRepository("user_session");
    const logs = await repo.listAlertLogs(100);
    return NextResponse.json({
      ok: true,
      mail_channel: getActiveMailChannelInfo(),
      logs,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "查询提醒日志失败" },
      { status: 500 }
    );
  }
}

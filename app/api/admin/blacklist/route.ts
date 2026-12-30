import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/auth";
import { DuplicateResourceError, getRepository } from "@/lib/db";

/**
 * 黑名单词库管理接口
 * GET  /api/admin/blacklist
 * POST /api/admin/blacklist
 */

const createBlacklistSchema = z.object({
  rule_type: z.enum(["title_keyword", "shop_keyword"]),
  keyword: z.string().trim().min(1, "黑名单关键词不能为空").max(80),
  is_active: z.boolean().optional().default(true),
});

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
    const rules = await repo.listBlacklistRules();
    return NextResponse.json({ ok: true, rules });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "查询黑名单失败" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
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

  const parsed = createBlacklistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "参数校验失败" },
      { status: 400 }
    );
  }

  try {
    const repo = await getRepository("user_session");
    const rule = await repo.createBlacklistRule(parsed.data);
    return NextResponse.json({ ok: true, rule }, { status: 201 });
  } catch (err) {
    if (err instanceof DuplicateResourceError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "创建黑名单失败" },
      { status: 500 }
    );
  }
}

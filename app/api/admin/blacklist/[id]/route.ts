import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/auth";
import { getRepository } from "@/lib/db";

/**
 * 单条黑名单规则更新 / 删除接口
 * PATCH  /api/admin/blacklist/[id]
 * DELETE /api/admin/blacklist/[id]
 */

const updateBlacklistSchema = z.object({
  rule_type: z.enum(["title_keyword", "shop_keyword"]).optional(),
  keyword: z.string().trim().min(1).max(80).optional(),
  is_active: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<"/api/admin/blacklist/[id]">
) {
  const auth = await requireAdminUser();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }

  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json(
      { ok: false, error: "无效的规则 ID" },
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

  const parsed = updateBlacklistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "参数校验失败" },
      { status: 400 }
    );
  }

  try {
    const repo = await getRepository("user_session");
    const rule = await repo.updateBlacklistRule(id, parsed.data);
    if (!rule) {
      return NextResponse.json(
        { ok: false, error: "未找到对应的黑名单规则" },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, rule });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "更新黑名单失败" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  ctx: RouteContext<"/api/admin/blacklist/[id]">
) {
  const auth = await requireAdminUser();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }

  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json(
      { ok: false, error: "无效的规则 ID" },
      { status: 400 }
    );
  }

  try {
    const repo = await getRepository("user_session");
    const deleted = await repo.deleteBlacklistRule(id);
    if (!deleted) {
      return NextResponse.json(
        { ok: false, error: "未找到对应的黑名单规则" },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, id });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "删除黑名单失败" },
      { status: 500 }
    );
  }
}

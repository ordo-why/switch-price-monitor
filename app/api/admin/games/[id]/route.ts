import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/auth";
import { getRepository } from "@/lib/db";

/**
 * 单个监控游戏更新与删除接口
 * PATCH  /api/admin/games/[id]
 * DELETE /api/admin/games/[id]
 */

const updateGameSchema = z.object({
  title_zh: z.string().trim().min(1).max(120).optional(),
  title_en: z.string().trim().min(1).max(160).optional(),
  eshop_nsuid: z
    .string()
    .trim()
    .max(32)
    .nullable()
    .optional()
    .transform((v) => (v === "" ? null : v)),
  pdd_keyword: z.string().trim().min(1).max(160).optional(),
  cover_url: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((v) => (v === "" ? null : v)),
  min_valid_price_cny: z.coerce.number().min(0).max(99999).optional(),
  is_active: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<"/api/admin/games/[id]">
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
      { ok: false, error: "无效的游戏 ID" },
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

  const parsed = updateGameSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "参数校验失败" },
      { status: 400 }
    );
  }

  try {
    const repo = await getRepository("user_session");
    const game = await repo.updateGame(id, parsed.data);
    if (!game) {
      return NextResponse.json(
        { ok: false, error: "未找到对应的游戏" },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, game });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "更新游戏失败" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  ctx: RouteContext<"/api/admin/games/[id]">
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
      { ok: false, error: "无效的游戏 ID" },
      { status: 400 }
    );
  }

  try {
    const repo = await getRepository("user_session");
    const deleted = await repo.deleteGame(id);
    if (!deleted) {
      return NextResponse.json(
        { ok: false, error: "未找到对应的游戏" },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, id });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "删除游戏失败" },
      { status: 500 }
    );
  }
}

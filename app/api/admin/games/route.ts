import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/auth";
import { getRepository } from "@/lib/db";

/**
 * 监控游戏管理接口（列表 / 新增）
 * GET  /api/admin/games
 * POST /api/admin/games
 */

const createGameSchema = z.object({
  title_zh: z.string().trim().min(1, "中文名称不能为空").max(120),
  title_en: z.string().trim().min(1, "英文名称不能为空").max(160),
  eshop_nsuid: z
    .string()
    .trim()
    .max(32)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
  pdd_keyword: z.string().trim().min(1, "拼多多搜索关键词不能为空").max(160),
  cover_url: z
    .string()
    .trim()
    .max(500)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
  min_valid_price_cny: z.coerce
    .number()
    .min(0, "最低合理价不能为负数")
    .max(99999),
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
    const games = await repo.listGames();
    return NextResponse.json({ ok: true, games });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "查询游戏失败" },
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

  const parsed = createGameSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "参数校验失败",
      },
      { status: 400 }
    );
  }

  try {
    const repo = await getRepository("user_session");
    const game = await repo.createGame(parsed.data);
    return NextResponse.json({ ok: true, game }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "创建游戏失败" },
      { status: 500 }
    );
  }
}

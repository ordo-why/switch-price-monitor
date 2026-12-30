import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyIngestApiKey } from "@/lib/auth";
import { getRepository } from "@/lib/db";
import { isAdminStorageReady } from "@/lib/env";
import { processPhysicalIngest } from "@/lib/ingest/physical";
import type { PhysicalIngestItem } from "@/lib/types";

/**
 * 拼多多百亿补贴实体卡带上报接口
 * POST /api/ingest/physical
 *
 * 鉴权：请求头 x-api-key 必须匹配服务端 INGEST_API_KEY（local 模式有内置默认值）
 * 请求体：支持单条对象、对象数组，或 { items: [...] } 包装格式
 */

const physicalItemSchema = z.object({
  game_id: z.string().uuid().optional(),
  game_title: z.string().trim().min(1).optional(),
  pdd_keyword: z.string().trim().min(1).optional(),
  eshop_nsuid: z.string().trim().min(1).optional(),
  item_title: z.string().trim().min(1, "item_title 不能为空"),
  shop_name: z.string().trim().nullable().optional(),
  price_cny: z.coerce.number(),
  original_price: z.coerce.number().optional(),
  currency: z.string().trim().min(1).max(10).optional(),
  condition: z.string().trim().optional(),
  platform: z.string().trim().min(1).max(60).optional(),
  product_url: z.string().trim().nullable().optional(),
  captured_at: z.string().trim().optional(),
});

const requestBodySchema = z.union([
  z.array(physicalItemSchema).min(1, "至少需要上报 1 条商品记录").max(200),
  z.object({
    items: z
      .array(physicalItemSchema)
      .min(1, "items 至少需要包含 1 条商品记录")
      .max(200),
  }),
  physicalItemSchema,
]);

export async function POST(request: Request) {
  const authCheck = verifyIngestApiKey(request);
  if (!authCheck.ok) {
    return NextResponse.json(
      { ok: false, error: authCheck.error ?? "鉴权失败" },
      { status: 401 }
    );
  }

  if (!isAdminStorageReady()) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "当前为 Supabase 模式，请先配置 NEXT_PUBLIC_SUPABASE_URL 与 SUPABASE_SERVICE_ROLE_KEY",
      },
      { status: 503 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "请求体必须是合法的 JSON" },
      { status: 400 }
    );
  }

  const parsed = requestBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "请求参数校验失败",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const items: PhysicalIngestItem[] = Array.isArray(parsed.data)
    ? parsed.data
    : "items" in parsed.data
      ? parsed.data.items
      : [parsed.data];

  try {
    const repo = await getRepository("admin_service");
    const summary = await processPhysicalIngest(repo, items);

    return NextResponse.json({
      ok: true,
      storage_mode: repo.mode,
      ...summary,
    });
  } catch (err) {
    console.error("[API /api/ingest/physical] 处理异常:", err);
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "实体上报处理失败",
      },
      { status: 500 }
    );
  }
}

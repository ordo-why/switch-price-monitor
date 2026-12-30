import { connection, NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/auth";
import { getRepository } from "@/lib/db";
import { isAdminStorageReady } from "@/lib/env";
import { syncDigitalPrices } from "@/lib/sync/digital";

/**
 * Nintendo eShop 多区服数字版同步定时任务接口
 * POST /api/cron/sync-digital（同时兼容 GET 供 Vercel Cron 调用）
 */

async function handleSync(request: Request) {
  await connection();

  const authCheck = verifyCronSecret(request);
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

  const url = new URL(request.url);
  let regions: string[] | undefined;
  let forceMock: boolean | undefined;
  let fallbackToMockOnFailure: boolean | undefined;

  const queryRegions = url.searchParams.get("regions");
  if (queryRegions) {
    regions = queryRegions
      .split(",")
      .map((r) => r.trim().toUpperCase())
      .filter(Boolean);
  }
  if (url.searchParams.has("mock")) {
    forceMock = url.searchParams.get("mock") === "true";
  }
  if (url.searchParams.has("fallback_to_mock")) {
    fallbackToMockOnFailure =
      url.searchParams.get("fallback_to_mock") === "true";
  }

  if (request.method === "POST") {
    try {
      const text = await request.text();
      if (text.trim()) {
        const body = JSON.parse(text) as {
          regions?: string[];
          mock?: boolean;
          fallback_to_mock?: boolean;
        };
        if (Array.isArray(body.regions) && body.regions.length > 0) {
          regions = body.regions.map((r) => String(r).trim().toUpperCase());
        }
        if (typeof body.mock === "boolean") {
          forceMock = body.mock;
        }
        if (typeof body.fallback_to_mock === "boolean") {
          fallbackToMockOnFailure = body.fallback_to_mock;
        }
      }
    } catch {
      return NextResponse.json(
        { ok: false, error: "POST 请求体必须为合法 JSON" },
        { status: 400 }
      );
    }
  }

  try {
    const repo = await getRepository("admin_service");
    const result = await syncDigitalPrices(repo, {
      regions,
      forceMock,
      fallbackToMockOnFailure,
    });

    return NextResponse.json({
      ok: true,
      storage_mode: repo.mode,
      ...result,
    });
  } catch (err) {
    console.error("[API /api/cron/sync-digital] 同步异常:", err);
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "数字版价格同步失败",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  return handleSync(request);
}

export async function GET(request: Request) {
  return handleSync(request);
}

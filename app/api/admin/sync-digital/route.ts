import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth";
import { getRepository } from "@/lib/db";
import { isAdminStorageReady } from "@/lib/env";
import { syncDigitalPrices } from "@/lib/sync/digital";

/**
 * 管理后台手动触发数字版同步接口
 * POST /api/admin/sync-digital
 */
export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }

  if (!isAdminStorageReady()) {
    return NextResponse.json(
      { ok: false, error: "当前为 Supabase 模式，请先配置 SUPABASE_SERVICE_ROLE_KEY" },
      { status: 503 }
    );
  }

  let forceMock: boolean | undefined;
  let fallbackToMockOnFailure = true;
  let regions: string[] | undefined;

  try {
    const text = await request.text();
    if (text.trim()) {
      const body = JSON.parse(text) as {
        mock?: boolean;
        fallback_to_mock?: boolean;
        regions?: string[];
      };
      if (typeof body.mock === "boolean") forceMock = body.mock;
      if (typeof body.fallback_to_mock === "boolean") {
        fallbackToMockOnFailure = body.fallback_to_mock;
      }
      if (Array.isArray(body.regions) && body.regions.length > 0) {
        regions = body.regions;
      }
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: "请求体必须为合法 JSON" },
      { status: 400 }
    );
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
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "手动触发同步失败",
      },
      { status: 500 }
    );
  }
}

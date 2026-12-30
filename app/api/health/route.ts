import { connection, NextResponse } from "next/server";
import {
  getEshopRegions,
  getPublicReadEnabled,
  getStorageMode,
  isAdminStorageReady,
  isEshopMockForced,
  isStorageReady,
} from "@/lib/env";
import { getActiveMailChannelInfo } from "@/lib/mailer";

/**
 * 服务健康检查与非敏感运行状态接口
 * GET /api/health
 */
export async function GET() {
  await connection();
  const storageMode = getStorageMode();
  return NextResponse.json({
    ok: true,
    service: "switch-price-monitor",
    storage_mode: storageMode,
    storage_ready: isStorageReady(),
    admin_storage_ready: isAdminStorageReady(),
    public_read_enabled: getPublicReadEnabled(),
    eshop_regions: getEshopRegions(),
    eshop_mock_forced: isEshopMockForced(),
    mail: getActiveMailChannelInfo(),
    timestamp: new Date().toISOString(),
  });
}

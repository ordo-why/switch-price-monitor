import { getRepository } from "./db";
import { isAdminStorageReady, isStorageReady } from "./env";
import type {
  AlertLogWithGame,
  BlacklistRule,
  Game,
  GamePriceSummary,
  PriceRecord,
} from "./types";

/**
 * 页面服务端数据查询层（基于 lib/db 统一抽象，透明兼容 local 与 supabase 模式）
 */

export async function fetchGamePriceSummaries(options: {
  usePublicServiceFallback: boolean;
  includeInactive?: boolean;
}): Promise<{ data: GamePriceSummary[]; error: string | null }> {
  const ready = options.usePublicServiceFallback
    ? isAdminStorageReady()
    : isStorageReady();
  if (!ready) {
    return {
      data: [],
      error: "存储后端尚未配置完整，请检查 .env.local 或切换 STORAGE_MODE=local。",
    };
  }

  try {
    const repo = await getRepository(
      options.usePublicServiceFallback ? "public_read" : "user_session"
    );
    const data = await repo.listGamePriceSummaries({
      includeInactive: options.includeInactive,
    });
    return { data, error: null };
  } catch (err) {
    return {
      data: [],
      error: err instanceof Error ? err.message : "查询价格总览失败",
    };
  }
}

export async function fetchGameDetailData(
  gameId: string,
  options: { usePublicServiceFallback: boolean }
): Promise<{
  summary: GamePriceSummary | null;
  records: PriceRecord[];
  error: string | null;
}> {
  const ready = options.usePublicServiceFallback
    ? isAdminStorageReady()
    : isStorageReady();
  if (!ready) {
    return {
      summary: null,
      records: [],
      error: "存储后端尚未配置完整，请检查 .env.local 或切换 STORAGE_MODE=local。",
    };
  }

  try {
    const repo = await getRepository(
      options.usePublicServiceFallback ? "public_read" : "user_session"
    );
    const [summary, records] = await Promise.all([
      repo.getGamePriceSummary(gameId),
      repo.listPriceRecordsByGame(gameId, 500),
    ]);

    if (!summary) {
      return { summary: null, records: [], error: null };
    }

    return { summary, records, error: null };
  } catch (err) {
    return {
      summary: null,
      records: [],
      error: err instanceof Error ? err.message : "查询游戏详情失败",
    };
  }
}

export async function fetchAdminDashboardData(): Promise<{
  games: Game[];
  blacklistRules: BlacklistRule[];
  alertLogs: AlertLogWithGame[];
  error: string | null;
}> {
  try {
    const repo = await getRepository("user_session");
    const [games, blacklistRules, alertLogs] = await Promise.all([
      repo.listGames(),
      repo.listBlacklistRules(),
      repo.listAlertLogs(80),
    ]);

    return { games, blacklistRules, alertLogs, error: null };
  } catch (err) {
    return {
      games: [],
      blacklistRules: [],
      alertLogs: [],
      error: err instanceof Error ? err.message : "加载管理后台数据失败",
    };
  }
}

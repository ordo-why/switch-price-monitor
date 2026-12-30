import { getEshopAdapter } from "../adapters/eshop";
import {
  evaluateAndDispatchLowPriceAlert,
  getHistoricalLowPriceCny,
} from "../alerts";
import type { CreatePriceRecordInput, StorageRepository } from "../db/types";
import { getEshopRegions } from "../env";
import { convertToCny, getFxRates } from "../fx";
import type { AlertTriggerDetail, DigitalSyncResult } from "../types";

/**
 * Nintendo eShop 多区服数字版同步编排模块（与底层存储解耦，支持 local 与 supabase）
 */

export interface SyncDigitalOptions {
  regions?: string[];
  forceMock?: boolean;
  fallbackToMockOnFailure?: boolean;
}

export async function syncDigitalPrices(
  repo: StorageRepository,
  options: SyncDigitalOptions = {}
): Promise<DigitalSyncResult> {
  const regions =
    options.regions && options.regions.length > 0
      ? options.regions.map((r) => r.trim().toUpperCase()).filter(Boolean)
      : getEshopRegions();

  const allActiveGames = await repo.listGames({ activeOnly: true });
  const games = allActiveGames.filter((g) => Boolean(g.eshop_nsuid?.trim()));

  const fxRates = await getFxRates();

  if (games.length === 0) {
    return {
      mode: options.forceMock ? "mock" : "live",
      regions,
      games_checked: 0,
      quotes_fetched: 0,
      inserted: 0,
      alerts_triggered: 0,
      fx_source: fxRates.source,
      errors: [],
      alert_details: [],
    };
  }

  const adapter = getEshopAdapter();
  const batch = await adapter.fetchPrices(games, regions, {
    forceMock: options.forceMock,
    fallbackToMockOnFailure: options.fallbackToMockOnFailure,
  });

  const mode: DigitalSyncResult["mode"] =
    batch.usedLive && batch.usedMock
      ? "mixed"
      : batch.usedMock
        ? "mock"
        : "live";

  if (batch.quotes.length === 0) {
    return {
      mode,
      regions,
      games_checked: games.length,
      quotes_fetched: 0,
      inserted: 0,
      alerts_triggered: 0,
      fx_source: fxRates.source,
      errors: batch.errors,
      alert_details: [],
    };
  }

  const gameById = new Map(games.map((g) => [g.id, g]));
  const rowsToInsert: CreatePriceRecordInput[] = [];
  const conversionErrors = [...batch.errors];

  for (const quote of batch.quotes) {
    try {
      const priceCny = convertToCny(
        quote.original_price,
        quote.currency,
        fxRates
      );
      if (!(priceCny > 0)) continue;

      rowsToInsert.push({
        game_id: quote.game_id,
        format: "digital",
        region: quote.region,
        condition: "new",
        platform:
          quote.source === "mock" ? "nintendo_eshop_mock" : "nintendo_eshop",
        shop_name: `Nintendo eShop ${quote.region}`,
        item_title: quote.item_title,
        original_price: quote.original_price,
        currency: quote.currency,
        price_cny: priceCny,
        product_url: quote.product_url,
        captured_at: quote.captured_at,
      });
    } catch (err) {
      conversionErrors.push(
        `[FX:${quote.region}/${quote.currency}] ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }

  if (rowsToInsert.length === 0) {
    return {
      mode,
      regions,
      games_checked: games.length,
      quotes_fetched: batch.quotes.length,
      inserted: 0,
      alerts_triggered: 0,
      fx_source: fxRates.source,
      errors: conversionErrors,
      alert_details: [],
    };
  }

  // 写入前获取历史数字最低价基准
  const affectedGameIds = Array.from(
    new Set(rowsToInsert.map((r) => r.game_id))
  );
  const previousLowMap = new Map<string, number | null>();

  await Promise.all(
    affectedGameIds.map(async (gameId) => {
      const low = await getHistoricalLowPriceCny(repo, gameId, "digital");
      previousLowMap.set(gameId, low);
    })
  );

  // 批量写入新价格
  await repo.insertPriceRecords(rowsToInsert);

  // 选出每款游戏本轮所有区服中最便宜的一条用于史低提醒判定
  const cheapestByGame = new Map<string, CreatePriceRecordInput>();
  for (const row of rowsToInsert) {
    const existing = cheapestByGame.get(row.game_id);
    if (!existing || row.price_cny < existing.price_cny) {
      cheapestByGame.set(row.game_id, row);
    }
  }

  const alertDetails: AlertTriggerDetail[] = [];

  for (const [gameId, bestRow] of cheapestByGame.entries()) {
    const game = gameById.get(gameId);
    if (!game) continue;

    const alertResult = await evaluateAndDispatchLowPriceAlert(repo, {
      gameId,
      gameTitleZh: game.title_zh,
      gameTitleEn: game.title_en,
      format: "digital",
      region: bestRow.region,
      previousLowCny: previousLowMap.get(gameId) ?? null,
      newLowCny: bestRow.price_cny,
      shopName: bestRow.shop_name,
      itemTitle: bestRow.item_title,
      productUrl: bestRow.product_url,
      capturedAt: bestRow.captured_at,
    });

    if (alertResult) {
      alertDetails.push(alertResult);
    }
  }

  const alertsTriggered = alertDetails.filter(
    (a) => a.status === "sent" || a.status === "mocked"
  ).length;

  return {
    mode,
    regions,
    games_checked: games.length,
    quotes_fetched: batch.quotes.length,
    inserted: rowsToInsert.length,
    alerts_triggered: alertsTriggered,
    fx_source: fxRates.source,
    errors: conversionErrors,
    alert_details: alertDetails,
  };
}

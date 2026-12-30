import {
  evaluateAndDispatchLowPriceAlert,
  getHistoricalLowPriceCny,
} from "../alerts";
import type { CreatePriceRecordInput, StorageRepository } from "../db/types";
import { evaluatePhysicalItem, normalizeMatchText } from "../filter";
import type {
  AlertTriggerDetail,
  FilteredItemDetail,
  Game,
  PhysicalIngestItem,
  PhysicalIngestResult,
} from "../types";

/**
 * 拼多多百亿补贴实体卡带上报处理模块（与底层存储解耦，支持 local 与 supabase）
 *
 * 处理流程：
 * 1. 预加载 games 与启用中的 blacklist_rules（单批次仅查询一次，避免 N+1）
 * 2. 匹配目标游戏（支持 game_id / eshop_nsuid / game_title / pdd_keyword）
 * 3. 调用 lib/filter.ts 执行成色、标题黑名单、店铺黑名单与游戏级最低合理价校验
 * 4. 在写入新记录前读取该游戏的历史实体最低价作为基准
 * 5. 批量写入所有通过清洗的有效记录到 price_records
 * 6. 对本批中刷新史低的游戏，按最低价触发邮件提醒与 24h 冷却判定
 */

function resolveGameForItem(
  item: PhysicalIngestItem,
  games: Game[]
): Game | undefined {
  if (item.game_id) {
    const byId = games.find((g) => g.id === item.game_id);
    if (byId) return byId;
  }

  if (item.eshop_nsuid) {
    const target = item.eshop_nsuid.trim();
    const byNsuid = games.find((g) => g.eshop_nsuid?.trim() === target);
    if (byNsuid) return byNsuid;
  }

  if (item.game_title) {
    const target = normalizeMatchText(item.game_title);
    const byTitle = games.find(
      (g) =>
        normalizeMatchText(g.title_zh) === target ||
        normalizeMatchText(g.title_en) === target
    );
    if (byTitle) return byTitle;
  }

  if (item.pdd_keyword) {
    const target = normalizeMatchText(item.pdd_keyword);
    const byKeyword = games.find(
      (g) => normalizeMatchText(g.pdd_keyword) === target
    );
    if (byKeyword) return byKeyword;
  }

  return undefined;
}

export async function processPhysicalIngest(
  repo: StorageRepository,
  items: PhysicalIngestItem[]
): Promise<PhysicalIngestResult> {
  if (items.length === 0) {
    return {
      received: 0,
      filtered: 0,
      inserted: 0,
      alerts_triggered: 0,
      filtered_details: [],
      alert_details: [],
    };
  }

  // 1. 预加载游戏清单与启用中的黑名单规则
  const [games, rules] = await Promise.all([
    repo.listGames(),
    repo.listBlacklistRules({ activeOnly: true }),
  ]);

  const filteredDetails: FilteredItemDetail[] = [];
  const validEntries: Array<{
    game: Game;
    row: CreatePriceRecordInput;
  }> = [];

  // 2. 逐条执行归属匹配与清洗过滤
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const game = resolveGameForItem(item, games);

    if (!game) {
      filteredDetails.push({
        index: i,
        item_title: item.item_title,
        shop_name: item.shop_name ?? null,
        price_cny: Number(item.price_cny) || 0,
        code: "GAME_NOT_FOUND",
        reason:
          "未匹配到对应的监控游戏（请检查 game_id / game_title / pdd_keyword）",
      });
      continue;
    }

    const decision = evaluatePhysicalItem(item, game, rules);
    if (!decision.passed) {
      filteredDetails.push({
        index: i,
        item_title: item.item_title,
        shop_name: item.shop_name ?? null,
        price_cny: Number(item.price_cny) || 0,
        code: decision.code ?? "INVALID_PRICE",
        reason: decision.reason ?? "未通过数据清洗规则",
        matched_keyword: decision.matchedKeyword,
      });
      continue;
    }

    const priceCny = Math.round(Number(item.price_cny) * 100) / 100;
    const originalPrice =
      item.original_price && Number.isFinite(Number(item.original_price))
        ? Math.round(Number(item.original_price) * 100) / 100
        : priceCny;

    const capturedAt =
      item.captured_at && !Number.isNaN(Date.parse(item.captured_at))
        ? new Date(item.captured_at).toISOString()
        : new Date().toISOString();

    validEntries.push({
      game,
      row: {
        game_id: game.id,
        format: "physical",
        region: "CN",
        condition: "new",
        platform: item.platform?.trim() || "pdd_subsidy",
        shop_name: item.shop_name?.trim() || null,
        item_title: item.item_title.trim(),
        original_price: originalPrice,
        currency: (item.currency?.trim() || "CNY").toUpperCase(),
        price_cny: priceCny,
        product_url: item.product_url?.trim() || null,
        captured_at: capturedAt,
      },
    });
  }

  if (validEntries.length === 0) {
    return {
      received: items.length,
      filtered: filteredDetails.length,
      inserted: 0,
      alerts_triggered: 0,
      filtered_details: filteredDetails,
      alert_details: [],
    };
  }

  // 3. 写入前先查询涉及游戏的历史实体最低价
  const affectedGameIds = Array.from(
    new Set(validEntries.map((entry) => entry.game.id))
  );
  const previousLowMap = new Map<string, number | null>();

  await Promise.all(
    affectedGameIds.map(async (gameId) => {
      const low = await getHistoricalLowPriceCny(repo, gameId, "physical");
      previousLowMap.set(gameId, low);
    })
  );

  // 4. 批量入库有效记录
  await repo.insertPriceRecords(validEntries.map((e) => e.row));

  // 5. 按游戏汇总本批最低有效价，执行史低判定与邮件发送
  const lowestInBatchByGame = new Map<
    string,
    (typeof validEntries)[number]
  >();

  for (const entry of validEntries) {
    const existing = lowestInBatchByGame.get(entry.game.id);
    if (!existing || entry.row.price_cny < existing.row.price_cny) {
      lowestInBatchByGame.set(entry.game.id, entry);
    }
  }

  const alertDetails: AlertTriggerDetail[] = [];

  for (const [gameId, bestEntry] of lowestInBatchByGame.entries()) {
    const previousLowCny = previousLowMap.get(gameId) ?? null;
    const alertResult = await evaluateAndDispatchLowPriceAlert(repo, {
      gameId,
      gameTitleZh: bestEntry.game.title_zh,
      gameTitleEn: bestEntry.game.title_en,
      format: "physical",
      region: "CN",
      previousLowCny,
      newLowCny: bestEntry.row.price_cny,
      shopName: bestEntry.row.shop_name,
      itemTitle: bestEntry.row.item_title,
      productUrl: bestEntry.row.product_url,
      capturedAt: bestEntry.row.captured_at,
    });

    if (alertResult) {
      alertDetails.push(alertResult);
    }
  }

  const alertsTriggered = alertDetails.filter(
    (a) => a.status === "sent" || a.status === "mocked"
  ).length;

  return {
    received: items.length,
    filtered: filteredDetails.length,
    inserted: validEntries.length,
    alerts_triggered: alertsTriggered,
    filtered_details: filteredDetails,
    alert_details: alertDetails,
  };
}

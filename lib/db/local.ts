import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type {
  AlertLog,
  AlertLogWithGame,
  BlacklistRule,
  Game,
  GamePriceSummary,
  PriceFormat,
  PriceRecord,
} from "../types";
import {
  createInitialSeedDatabase,
  type LocalDatabaseSchema,
} from "./seed";
import {
  DuplicateResourceError,
  type CreateAlertLogInput,
  type CreateBlacklistRuleInput,
  type CreateGameInput,
  type CreatePriceRecordInput,
  type StorageRepository,
  type UpdateBlacklistRuleInput,
  type UpdateGameInput,
} from "./types";

/**
 * 本地 JSON 文件持久化适配器（STORAGE_MODE=local 默认启用）
 *
 * 特点：
 * - 零外部依赖、零原生 C++ 编译，完美兼容 Windows / macOS / Linux。
 * - 默认持久化在项目内 data/switch-monitor.json；首次访问自动写入 5 款游戏种子与近 30 天模拟历史价。
 * - 使用串行写入队列 + 原子替换（写临时文件再 rename），避免并发上报导致 JSON 文件损坏。
 * - 汇总聚合算法与 supabase/migrations/001_init.sql 的 game_price_summary 视图保持完全一致。
 */

const PHYSICAL_BATCH_WINDOW_MS = 15 * 60 * 1000;

function tsOf(iso: string): number {
  const n = new Date(iso).getTime();
  return Number.isFinite(n) ? n : 0;
}

function buildGameSummary(
  game: Game,
  allRecords: PriceRecord[]
): GamePriceSummary {
  const physicalNew = allRecords.filter(
    (r) =>
      r.game_id === game.id && r.format === "physical" && r.condition === "new"
  );
  const digitalAll = allRecords.filter(
    (r) => r.game_id === game.id && r.format === "digital"
  );

  // 实体卡带：历史最低价 & 最近 15 分钟采集批次内最低价
  let histPhysicalLow: number | null = null;
  let currentPhysical: PriceRecord | null = null;

  if (physicalNew.length > 0) {
    let maxCapturedMs = -Infinity;
    for (const r of physicalNew) {
      if (histPhysicalLow === null || r.price_cny < histPhysicalLow) {
        histPhysicalLow = r.price_cny;
      }
      const ts = tsOf(r.captured_at);
      if (ts > maxCapturedMs) maxCapturedMs = ts;
    }

    const latestBatch = physicalNew.filter(
      (r) => tsOf(r.captured_at) >= maxCapturedMs - PHYSICAL_BATCH_WINDOW_MS
    );
    latestBatch.sort((a, b) => {
      if (a.price_cny !== b.price_cny) return a.price_cny - b.price_cny;
      return tsOf(b.captured_at) - tsOf(a.captured_at);
    });
    currentPhysical = latestBatch[0] ?? null;
  }

  // 数字版：历史最低价（含区服） & 各区服最新价中的跨区最低价
  let histDigitalBest: PriceRecord | null = null;
  let currentDigital: PriceRecord | null = null;

  if (digitalAll.length > 0) {
    const sortedForHist = [...digitalAll].sort((a, b) => {
      if (a.price_cny !== b.price_cny) return a.price_cny - b.price_cny;
      return tsOf(a.captured_at) - tsOf(b.captured_at);
    });
    histDigitalBest = sortedForHist[0] ?? null;

    const latestPerRegion = new Map<string, PriceRecord>();
    for (const r of digitalAll) {
      const existing = latestPerRegion.get(r.region);
      if (!existing || tsOf(r.captured_at) > tsOf(existing.captured_at)) {
        latestPerRegion.set(r.region, r);
      }
    }

    const regionLatestList = Array.from(latestPerRegion.values()).sort(
      (a, b) => {
        if (a.price_cny !== b.price_cny) return a.price_cny - b.price_cny;
        return tsOf(b.captured_at) - tsOf(a.captured_at);
      }
    );
    currentDigital = regionLatestList[0] ?? null;
  }

  const currentPhysicalPrice = currentPhysical?.price_cny ?? null;
  const currentDigitalPrice = currentDigital?.price_cny ?? null;
  const histDigitalLow = histDigitalBest?.price_cny ?? null;

  let bestCurrentPrice: number | null = null;
  if (currentPhysicalPrice !== null && currentDigitalPrice !== null) {
    bestCurrentPrice = Math.min(currentPhysicalPrice, currentDigitalPrice);
  } else {
    bestCurrentPrice = currentPhysicalPrice ?? currentDigitalPrice;
  }

  const physTs = currentPhysical ? tsOf(currentPhysical.captured_at) : 0;
  const digiTs = currentDigital ? tsOf(currentDigital.captured_at) : 0;
  const lastUpdatedAt =
    physTs === 0 && digiTs === 0
      ? null
      : new Date(Math.max(physTs, digiTs)).toISOString();

  return {
    game_id: game.id,
    title_zh: game.title_zh,
    title_en: game.title_en,
    eshop_nsuid: game.eshop_nsuid,
    pdd_keyword: game.pdd_keyword,
    cover_url: game.cover_url,
    min_valid_price_cny: Number(game.min_valid_price_cny),
    is_active: Boolean(game.is_active),
    created_at: game.created_at,
    current_physical_price_cny: currentPhysicalPrice,
    current_physical_shop: currentPhysical?.shop_name ?? null,
    current_physical_title: currentPhysical?.item_title ?? null,
    current_physical_url: currentPhysical?.product_url ?? null,
    current_physical_captured_at: currentPhysical?.captured_at ?? null,
    hist_physical_low_cny: histPhysicalLow,
    physical_record_count: physicalNew.length,
    is_physical_at_low:
      currentPhysicalPrice !== null &&
      histPhysicalLow !== null &&
      currentPhysicalPrice <= histPhysicalLow,
    current_digital_price_cny: currentDigitalPrice,
    current_digital_region: currentDigital?.region ?? null,
    current_digital_original_price: currentDigital?.original_price ?? null,
    current_digital_currency: currentDigital?.currency ?? null,
    current_digital_url: currentDigital?.product_url ?? null,
    current_digital_captured_at: currentDigital?.captured_at ?? null,
    hist_digital_low_cny: histDigitalLow,
    hist_digital_low_region: histDigitalBest?.region ?? null,
    digital_record_count: digitalAll.length,
    is_digital_at_low:
      currentDigitalPrice !== null &&
      histDigitalLow !== null &&
      currentDigitalPrice <= histDigitalLow,
    best_current_price_cny: bestCurrentPrice,
    last_updated_at: lastUpdatedAt,
  };
}

export class LocalJsonRepository implements StorageRepository {
  readonly mode = "local" as const;
  private readonly filePath: string;
  private lockQueue: Promise<unknown> = Promise.resolve();

  constructor(filePath?: string) {
    this.filePath =
      filePath ??
      path.resolve(
        /*turbopackIgnore: true*/ process.cwd(),
        process.env.LOCAL_DATA_FILE?.trim() || "data/switch-monitor.json"
      );
  }

  getDataFilePath(): string {
    return this.filePath;
  }

  /** 串行化读写临界区，确保并发请求不会互相覆盖本地 JSON 文件 */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.lockQueue.then(task, task);
    this.lockQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private async writeAtomically(db: LocalDatabaseSchema): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const serialized = JSON.stringify(db, null, 2);
    const tmpFile = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;

    await fs.writeFile(tmpFile, serialized, "utf8");
    try {
      await fs.rename(tmpFile, this.filePath);
    } catch {
      // Windows 极少数杀毒软件占用文件句柄时兜底直接覆盖
      await fs.writeFile(this.filePath, serialized, "utf8");
      await fs.rm(tmpFile, { force: true }).catch(() => undefined);
    }
  }

  private async loadDb(): Promise<LocalDatabaseSchema> {
    try {
      const content = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(content) as Partial<LocalDatabaseSchema>;
      if (
        Array.isArray(parsed.games) &&
        Array.isArray(parsed.price_records) &&
        Array.isArray(parsed.blacklist_rules) &&
        Array.isArray(parsed.alert_logs)
      ) {
        return {
          version: parsed.version ?? 1,
          games: parsed.games,
          price_records: parsed.price_records,
          blacklist_rules: parsed.blacklist_rules,
          alert_logs: parsed.alert_logs,
        };
      }
    } catch {
      // 文件不存在或为空，进入自动种子初始化
    }

    const seeded = createInitialSeedDatabase();
    await this.writeAtomically(seeded);
    return seeded;
  }

  private async mutateDb<T>(
    updater: (db: LocalDatabaseSchema) => T | Promise<T>
  ): Promise<T> {
    return this.enqueue(async () => {
      const db = await this.loadDb();
      const result = await updater(db);
      await this.writeAtomically(db);
      return result;
    });
  }

  // -------------------- 监控游戏 CRUD --------------------
  async listGames(options?: { activeOnly?: boolean }): Promise<Game[]> {
    const db = await this.enqueue(() => this.loadDb());
    const list = options?.activeOnly
      ? db.games.filter((g) => g.is_active)
      : db.games;
    return [...list].sort((a, b) => tsOf(b.created_at) - tsOf(a.created_at));
  }

  async getGameById(id: string): Promise<Game | null> {
    const db = await this.enqueue(() => this.loadDb());
    return db.games.find((g) => g.id === id) ?? null;
  }

  async createGame(input: CreateGameInput): Promise<Game> {
    return this.mutateDb((db) => {
      const game: Game = {
        id: crypto.randomUUID(),
        title_zh: input.title_zh,
        title_en: input.title_en,
        eshop_nsuid: input.eshop_nsuid ?? null,
        pdd_keyword: input.pdd_keyword,
        cover_url: input.cover_url ?? null,
        min_valid_price_cny: Number(input.min_valid_price_cny),
        is_active: input.is_active ?? true,
        created_at: new Date().toISOString(),
      };
      db.games.push(game);
      return game;
    });
  }

  async updateGame(id: string, patch: UpdateGameInput): Promise<Game | null> {
    return this.mutateDb((db) => {
      const idx = db.games.findIndex((g) => g.id === id);
      if (idx === -1) return null;
      const existing = db.games[idx];
      const updated: Game = {
        ...existing,
        ...(patch.title_zh !== undefined ? { title_zh: patch.title_zh } : {}),
        ...(patch.title_en !== undefined ? { title_en: patch.title_en } : {}),
        ...(patch.eshop_nsuid !== undefined
          ? { eshop_nsuid: patch.eshop_nsuid }
          : {}),
        ...(patch.pdd_keyword !== undefined
          ? { pdd_keyword: patch.pdd_keyword }
          : {}),
        ...(patch.cover_url !== undefined ? { cover_url: patch.cover_url } : {}),
        ...(patch.min_valid_price_cny !== undefined
          ? { min_valid_price_cny: Number(patch.min_valid_price_cny) }
          : {}),
        ...(patch.is_active !== undefined ? { is_active: patch.is_active } : {}),
      };
      db.games[idx] = updated;
      return updated;
    });
  }

  async deleteGame(id: string): Promise<boolean> {
    return this.mutateDb((db) => {
      const before = db.games.length;
      db.games = db.games.filter((g) => g.id !== id);
      if (db.games.length === before) return false;
      // 与 Postgres ON DELETE CASCADE 一致，同步清理关联历史价格与提醒日志
      db.price_records = db.price_records.filter((r) => r.game_id !== id);
      db.alert_logs = db.alert_logs.filter((a) => a.game_id !== id);
      return true;
    });
  }

  // -------------------- 价格记录 --------------------
  async listPriceRecordsByGame(
    gameId: string,
    limit = 500
  ): Promise<PriceRecord[]> {
    const db = await this.enqueue(() => this.loadDb());
    const list = db.price_records
      .filter((r) => r.game_id === gameId)
      .sort((a, b) => tsOf(a.captured_at) - tsOf(b.captured_at));
    return list.slice(-limit);
  }

  async insertPriceRecords(
    rows: CreatePriceRecordInput[]
  ): Promise<PriceRecord[]> {
    if (rows.length === 0) return [];
    return this.mutateDb((db) => {
      const inserted: PriceRecord[] = rows.map((row) => ({
        id: crypto.randomUUID(),
        ...row,
        original_price: Number(row.original_price),
        price_cny: Number(row.price_cny),
      }));
      db.price_records.push(...inserted);
      return inserted;
    });
  }

  async getHistoricalLowPriceCny(
    gameId: string,
    format: PriceFormat
  ): Promise<number | null> {
    const db = await this.enqueue(() => this.loadDb());
    let lowest: number | null = null;
    for (const r of db.price_records) {
      if (r.game_id !== gameId || r.format !== format) continue;
      if (format === "physical" && r.condition !== "new") continue;
      if (lowest === null || r.price_cny < lowest) {
        lowest = r.price_cny;
      }
    }
    return lowest;
  }

  // -------------------- 聚合汇总 --------------------
  async listGamePriceSummaries(options?: {
    includeInactive?: boolean;
  }): Promise<GamePriceSummary[]> {
    const db = await this.enqueue(() => this.loadDb());
    const games = options?.includeInactive
      ? db.games
      : db.games.filter((g) => g.is_active);

    return [...games]
      .sort((a, b) => {
        if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
        return tsOf(a.created_at) - tsOf(b.created_at);
      })
      .map((game) => buildGameSummary(game, db.price_records));
  }

  async getGamePriceSummary(gameId: string): Promise<GamePriceSummary | null> {
    const db = await this.enqueue(() => this.loadDb());
    const game = db.games.find((g) => g.id === gameId);
    if (!game) return null;
    return buildGameSummary(game, db.price_records);
  }

  // -------------------- 黑名单 CRUD --------------------
  async listBlacklistRules(options?: {
    activeOnly?: boolean;
  }): Promise<BlacklistRule[]> {
    const db = await this.enqueue(() => this.loadDb());
    const list = options?.activeOnly
      ? db.blacklist_rules.filter((r) => r.is_active)
      : db.blacklist_rules;
    return [...list].sort((a, b) => {
      if (a.rule_type !== b.rule_type) {
        return a.rule_type.localeCompare(b.rule_type);
      }
      return tsOf(b.created_at) - tsOf(a.created_at);
    });
  }

  async createBlacklistRule(
    input: CreateBlacklistRuleInput
  ): Promise<BlacklistRule> {
    return this.mutateDb((db) => {
      const normalizedKw = input.keyword.trim().toLowerCase();
      const dup = db.blacklist_rules.find(
        (r) =>
          r.rule_type === input.rule_type &&
          r.keyword.trim().toLowerCase() === normalizedKw
      );
      if (dup) {
        throw new DuplicateResourceError("该黑名单关键词已存在");
      }

      const rule: BlacklistRule = {
        id: crypto.randomUUID(),
        rule_type: input.rule_type,
        keyword: input.keyword.trim(),
        is_active: input.is_active ?? true,
        created_at: new Date().toISOString(),
      };
      db.blacklist_rules.push(rule);
      return rule;
    });
  }

  async updateBlacklistRule(
    id: string,
    patch: UpdateBlacklistRuleInput
  ): Promise<BlacklistRule | null> {
    return this.mutateDb((db) => {
      const idx = db.blacklist_rules.findIndex((r) => r.id === id);
      if (idx === -1) return null;
      const updated: BlacklistRule = {
        ...db.blacklist_rules[idx],
        ...(patch.rule_type !== undefined ? { rule_type: patch.rule_type } : {}),
        ...(patch.keyword !== undefined
          ? { keyword: patch.keyword.trim() }
          : {}),
        ...(patch.is_active !== undefined ? { is_active: patch.is_active } : {}),
      };
      db.blacklist_rules[idx] = updated;
      return updated;
    });
  }

  async deleteBlacklistRule(id: string): Promise<boolean> {
    return this.mutateDb((db) => {
      const before = db.blacklist_rules.length;
      db.blacklist_rules = db.blacklist_rules.filter((r) => r.id !== id);
      return db.blacklist_rules.length < before;
    });
  }

  // -------------------- 邮件告警日志 --------------------
  async listAlertLogs(limit = 80): Promise<AlertLogWithGame[]> {
    const db = await this.enqueue(() => this.loadDb());
    const gameMap = new Map(db.games.map((g) => [g.id, g]));
    return [...db.alert_logs]
      .sort((a, b) => tsOf(b.sent_at) - tsOf(a.sent_at))
      .slice(0, limit)
      .map((log) => {
        const g = gameMap.get(log.game_id);
        return {
          ...log,
          games: g ? { title_zh: g.title_zh, title_en: g.title_en } : null,
        };
      });
  }

  async getLatestEffectiveAlert(
    gameId: string,
    format: PriceFormat
  ): Promise<AlertLog | null> {
    const db = await this.enqueue(() => this.loadDb());
    const matches = db.alert_logs
      .filter(
        (a) =>
          a.game_id === gameId &&
          a.format === format &&
          (a.status === "sent" || a.status === "mocked")
      )
      .sort((a, b) => tsOf(b.sent_at) - tsOf(a.sent_at));
    return matches[0] ?? null;
  }

  async insertAlertLog(input: CreateAlertLogInput): Promise<AlertLog> {
    return this.mutateDb((db) => {
      const log: AlertLog = {
        id: crypto.randomUUID(),
        game_id: input.game_id,
        format: input.format,
        previous_low_cny: input.previous_low_cny,
        new_low_cny: Number(input.new_low_cny),
        channel: input.channel,
        status: input.status,
        sent_at: input.sent_at ?? new Date().toISOString(),
      };
      db.alert_logs.push(log);
      return log;
    });
  }
}

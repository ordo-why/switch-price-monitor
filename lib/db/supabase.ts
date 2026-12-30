import type { SupabaseClient } from "@supabase/supabase-js";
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
 * Supabase PostgreSQL 存储适配器（STORAGE_MODE=supabase 时启用）
 * 与 supabase/migrations/001_init.sql 创建的表结构、RLS 策略及 game_price_summary 视图完全对应。
 */

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function normalizeGame(row: Record<string, unknown>): Game {
  return {
    id: String(row.id),
    title_zh: String(row.title_zh),
    title_en: String(row.title_en),
    eshop_nsuid: row.eshop_nsuid ? String(row.eshop_nsuid) : null,
    pdd_keyword: String(row.pdd_keyword),
    cover_url: row.cover_url ? String(row.cover_url) : null,
    min_valid_price_cny: Number(row.min_valid_price_cny ?? 0),
    is_active: Boolean(row.is_active),
    created_at: String(row.created_at),
  };
}

function normalizePriceRecord(row: Record<string, unknown>): PriceRecord {
  return {
    id: String(row.id),
    game_id: String(row.game_id),
    format: row.format === "digital" ? "digital" : "physical",
    region: String(row.region ?? "CN"),
    condition: row.condition === "used" ? "used" : "new",
    platform: String(row.platform ?? ""),
    shop_name: row.shop_name ? String(row.shop_name) : null,
    item_title: String(row.item_title ?? ""),
    original_price: Number(row.original_price ?? 0),
    currency: String(row.currency ?? "CNY"),
    price_cny: Number(row.price_cny ?? 0),
    product_url: row.product_url ? String(row.product_url) : null,
    captured_at: String(row.captured_at),
  };
}

function normalizeSummaryRow(row: Record<string, unknown>): GamePriceSummary {
  return {
    game_id: String(row.game_id),
    title_zh: String(row.title_zh),
    title_en: String(row.title_en),
    eshop_nsuid: row.eshop_nsuid ? String(row.eshop_nsuid) : null,
    pdd_keyword: String(row.pdd_keyword),
    cover_url: row.cover_url ? String(row.cover_url) : null,
    min_valid_price_cny: Number(row.min_valid_price_cny ?? 0),
    is_active: Boolean(row.is_active),
    created_at: String(row.created_at),
    current_physical_price_cny: toNullableNumber(row.current_physical_price_cny),
    current_physical_shop: row.current_physical_shop
      ? String(row.current_physical_shop)
      : null,
    current_physical_title: row.current_physical_title
      ? String(row.current_physical_title)
      : null,
    current_physical_url: row.current_physical_url
      ? String(row.current_physical_url)
      : null,
    current_physical_captured_at: row.current_physical_captured_at
      ? String(row.current_physical_captured_at)
      : null,
    hist_physical_low_cny: toNullableNumber(row.hist_physical_low_cny),
    physical_record_count: Number(row.physical_record_count ?? 0),
    is_physical_at_low: Boolean(row.is_physical_at_low),
    current_digital_price_cny: toNullableNumber(row.current_digital_price_cny),
    current_digital_region: row.current_digital_region
      ? String(row.current_digital_region)
      : null,
    current_digital_original_price: toNullableNumber(
      row.current_digital_original_price
    ),
    current_digital_currency: row.current_digital_currency
      ? String(row.current_digital_currency)
      : null,
    current_digital_url: row.current_digital_url
      ? String(row.current_digital_url)
      : null,
    current_digital_captured_at: row.current_digital_captured_at
      ? String(row.current_digital_captured_at)
      : null,
    hist_digital_low_cny: toNullableNumber(row.hist_digital_low_cny),
    hist_digital_low_region: row.hist_digital_low_region
      ? String(row.hist_digital_low_region)
      : null,
    digital_record_count: Number(row.digital_record_count ?? 0),
    is_digital_at_low: Boolean(row.is_digital_at_low),
    best_current_price_cny: toNullableNumber(row.best_current_price_cny),
    last_updated_at: row.last_updated_at ? String(row.last_updated_at) : null,
  };
}

export class SupabaseRepository implements StorageRepository {
  readonly mode = "supabase" as const;

  constructor(private readonly client: SupabaseClient) {}

  // -------------------- 监控游戏 CRUD --------------------
  async listGames(options?: { activeOnly?: boolean }): Promise<Game[]> {
    let query = this.client
      .from("games")
      .select("*")
      .order("created_at", { ascending: false });

    if (options?.activeOnly) {
      query = query.eq("is_active", true);
    }

    const { data, error } = await query;
    if (error) throw new Error(`查询 games 失败: ${error.message}`);
    return (data ?? []).map((r) => normalizeGame(r as Record<string, unknown>));
  }

  async getGameById(id: string): Promise<Game | null> {
    const { data, error } = await this.client
      .from("games")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(`查询游戏失败: ${error.message}`);
    return data ? normalizeGame(data as Record<string, unknown>) : null;
  }

  async createGame(input: CreateGameInput): Promise<Game> {
    const { data, error } = await this.client
      .from("games")
      .insert(input)
      .select("*")
      .single();
    if (error) throw new Error(`创建游戏失败: ${error.message}`);
    return normalizeGame(data as Record<string, unknown>);
  }

  async updateGame(id: string, patch: UpdateGameInput): Promise<Game | null> {
    const { data, error } = await this.client
      .from("games")
      .update(patch)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(`更新游戏失败: ${error.message}`);
    return data ? normalizeGame(data as Record<string, unknown>) : null;
  }

  async deleteGame(id: string): Promise<boolean> {
    const { error } = await this.client.from("games").delete().eq("id", id);
    if (error) throw new Error(`删除游戏失败: ${error.message}`);
    return true;
  }

  // -------------------- 价格记录 --------------------
  async listPriceRecordsByGame(
    gameId: string,
    limit = 500
  ): Promise<PriceRecord[]> {
    const { data, error } = await this.client
      .from("price_records")
      .select("*")
      .eq("game_id", gameId)
      .order("captured_at", { ascending: true })
      .limit(limit);
    if (error) throw new Error(`查询价格历史失败: ${error.message}`);
    return (data ?? []).map((r) =>
      normalizePriceRecord(r as Record<string, unknown>)
    );
  }

  async insertPriceRecords(
    rows: CreatePriceRecordInput[]
  ): Promise<PriceRecord[]> {
    if (rows.length === 0) return [];
    const { data, error } = await this.client
      .from("price_records")
      .insert(rows)
      .select("*");
    if (error) throw new Error(`写入 price_records 失败: ${error.message}`);
    return (data ?? []).map((r) =>
      normalizePriceRecord(r as Record<string, unknown>)
    );
  }

  async getHistoricalLowPriceCny(
    gameId: string,
    format: PriceFormat
  ): Promise<number | null> {
    let query = this.client
      .from("price_records")
      .select("price_cny")
      .eq("game_id", gameId)
      .eq("format", format)
      .order("price_cny", { ascending: true })
      .limit(1);

    if (format === "physical") {
      query = query.eq("condition", "new");
    }

    const { data, error } = await query.maybeSingle();
    if (error) throw new Error(`查询历史最低价失败: ${error.message}`);
    return data ? toNullableNumber(data.price_cny) : null;
  }

  // -------------------- 汇总视图 --------------------
  async listGamePriceSummaries(options?: {
    includeInactive?: boolean;
  }): Promise<GamePriceSummary[]> {
    let query = this.client
      .from("game_price_summary")
      .select("*")
      .order("is_active", { ascending: false })
      .order("created_at", { ascending: true });

    if (!options?.includeInactive) {
      query = query.eq("is_active", true);
    }

    const { data, error } = await query;
    if (error) throw new Error(`查询 game_price_summary 失败: ${error.message}`);
    return (data ?? []).map((r) =>
      normalizeSummaryRow(r as Record<string, unknown>)
    );
  }

  async getGamePriceSummary(gameId: string): Promise<GamePriceSummary | null> {
    const { data, error } = await this.client
      .from("game_price_summary")
      .select("*")
      .eq("game_id", gameId)
      .maybeSingle();
    if (error) throw new Error(`查询游戏价格汇总失败: ${error.message}`);
    return data ? normalizeSummaryRow(data as Record<string, unknown>) : null;
  }

  // -------------------- 黑名单 CRUD --------------------
  async listBlacklistRules(options?: {
    activeOnly?: boolean;
  }): Promise<BlacklistRule[]> {
    let query = this.client
      .from("blacklist_rules")
      .select("*")
      .order("rule_type", { ascending: true })
      .order("created_at", { ascending: false });

    if (options?.activeOnly) {
      query = query.eq("is_active", true);
    }

    const { data, error } = await query;
    if (error) throw new Error(`查询黑名单规则失败: ${error.message}`);
    return (data ?? []) as BlacklistRule[];
  }

  async createBlacklistRule(
    input: CreateBlacklistRuleInput
  ): Promise<BlacklistRule> {
    const { data, error } = await this.client
      .from("blacklist_rules")
      .insert(input)
      .select("*")
      .single();
    if (error) {
      if (error.code === "23505") {
        throw new DuplicateResourceError("该黑名单关键词已存在");
      }
      throw new Error(`创建黑名单规则失败: ${error.message}`);
    }
    return data as BlacklistRule;
  }

  async updateBlacklistRule(
    id: string,
    patch: UpdateBlacklistRuleInput
  ): Promise<BlacklistRule | null> {
    const { data, error } = await this.client
      .from("blacklist_rules")
      .update(patch)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(`更新黑名单规则失败: ${error.message}`);
    return (data as BlacklistRule | null) ?? null;
  }

  async deleteBlacklistRule(id: string): Promise<boolean> {
    const { error } = await this.client
      .from("blacklist_rules")
      .delete()
      .eq("id", id);
    if (error) throw new Error(`删除黑名单规则失败: ${error.message}`);
    return true;
  }

  // -------------------- 邮件告警日志 --------------------
  async listAlertLogs(limit = 80): Promise<AlertLogWithGame[]> {
    const { data, error } = await this.client
      .from("alert_logs")
      .select("*, games(title_zh, title_en)")
      .order("sent_at", { ascending: false })
      .limit(limit);
    if (error) throw new Error(`查询提醒日志失败: ${error.message}`);
    return (data ?? []).map((item) => ({
      ...(item as AlertLogWithGame),
      previous_low_cny: toNullableNumber(item.previous_low_cny),
      new_low_cny: Number(item.new_low_cny),
    }));
  }

  async getLatestEffectiveAlert(
    gameId: string,
    format: PriceFormat
  ): Promise<AlertLog | null> {
    const { data, error } = await this.client
      .from("alert_logs")
      .select("*")
      .eq("game_id", gameId)
      .eq("format", format)
      .in("status", ["sent", "mocked"])
      .order("sent_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(`查询冷却日志失败: ${error.message}`);
    if (!data) return null;
    return {
      ...(data as AlertLog),
      previous_low_cny: toNullableNumber(data.previous_low_cny),
      new_low_cny: Number(data.new_low_cny),
    };
  }

  async insertAlertLog(input: CreateAlertLogInput): Promise<AlertLog> {
    const { data, error } = await this.client
      .from("alert_logs")
      .insert({
        game_id: input.game_id,
        format: input.format,
        previous_low_cny: input.previous_low_cny,
        new_low_cny: input.new_low_cny,
        channel: input.channel,
        status: input.status,
        ...(input.sent_at ? { sent_at: input.sent_at } : {}),
      })
      .select("*")
      .single();
    if (error) throw new Error(`写入 alert_logs 失败: ${error.message}`);
    return {
      ...(data as AlertLog),
      previous_low_cny: toNullableNumber(data.previous_low_cny),
      new_low_cny: Number(data.new_low_cny),
    };
  }
}

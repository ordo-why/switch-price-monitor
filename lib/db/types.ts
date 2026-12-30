import type {
  AlertLog,
  AlertLogWithGame,
  AlertStatus,
  BlacklistRule,
  BlacklistRuleType,
  Game,
  GamePriceSummary,
  ItemCondition,
  PriceFormat,
  PriceRecord,
} from "../types";

/**
 * 存储层统一抽象接口（lib/db）
 * 通过 STORAGE_MODE=local|supabase 在本地 JSON 持久化与云端 Supabase PostgreSQL 之间无缝切换。
 */

export type StorageMode = "local" | "supabase";

export interface CreateGameInput {
  title_zh: string;
  title_en: string;
  eshop_nsuid?: string | null;
  pdd_keyword: string;
  cover_url?: string | null;
  min_valid_price_cny: number;
  is_active?: boolean;
}

export interface UpdateGameInput {
  title_zh?: string;
  title_en?: string;
  eshop_nsuid?: string | null;
  pdd_keyword?: string;
  cover_url?: string | null;
  min_valid_price_cny?: number;
  is_active?: boolean;
}

export interface CreatePriceRecordInput {
  game_id: string;
  format: PriceFormat;
  region: string;
  condition: ItemCondition;
  platform: string;
  shop_name: string | null;
  item_title: string;
  original_price: number;
  currency: string;
  price_cny: number;
  product_url: string | null;
  captured_at: string;
}

export interface CreateBlacklistRuleInput {
  rule_type: BlacklistRuleType;
  keyword: string;
  is_active?: boolean;
}

export interface UpdateBlacklistRuleInput {
  rule_type?: BlacklistRuleType;
  keyword?: string;
  is_active?: boolean;
}

export interface CreateAlertLogInput {
  game_id: string;
  format: PriceFormat;
  previous_low_cny: number | null;
  new_low_cny: number;
  channel: string;
  status: AlertStatus;
  sent_at?: string;
}

/** 唯一键冲突错误（用于统一处理黑名单重复关键词 -> HTTP 409） */
export class DuplicateResourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DuplicateResourceError";
  }
}

export interface StorageRepository {
  readonly mode: StorageMode;

  // 监控游戏
  listGames(options?: { activeOnly?: boolean }): Promise<Game[]>;
  getGameById(id: string): Promise<Game | null>;
  createGame(input: CreateGameInput): Promise<Game>;
  updateGame(id: string, patch: UpdateGameInput): Promise<Game | null>;
  deleteGame(id: string): Promise<boolean>;

  // 价格记录与史低查询
  listPriceRecordsByGame(gameId: string, limit?: number): Promise<PriceRecord[]>;
  insertPriceRecords(rows: CreatePriceRecordInput[]): Promise<PriceRecord[]>;
  getHistoricalLowPriceCny(
    gameId: string,
    format: PriceFormat
  ): Promise<number | null>;

  // 汇总视图（对应 supabase game_price_summary）
  listGamePriceSummaries(options?: {
    includeInactive?: boolean;
  }): Promise<GamePriceSummary[]>;
  getGamePriceSummary(gameId: string): Promise<GamePriceSummary | null>;

  // 黑名单词库
  listBlacklistRules(options?: {
    activeOnly?: boolean;
  }): Promise<BlacklistRule[]>;
  createBlacklistRule(input: CreateBlacklistRuleInput): Promise<BlacklistRule>;
  updateBlacklistRule(
    id: string,
    patch: UpdateBlacklistRuleInput
  ): Promise<BlacklistRule | null>;
  deleteBlacklistRule(id: string): Promise<boolean>;

  // 邮件告警日志与冷却校验
  listAlertLogs(limit?: number): Promise<AlertLogWithGame[]>;
  getLatestEffectiveAlert(
    gameId: string,
    format: PriceFormat
  ): Promise<AlertLog | null>;
  insertAlertLog(input: CreateAlertLogInput): Promise<AlertLog>;
}

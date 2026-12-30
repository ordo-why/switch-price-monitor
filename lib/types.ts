/**
 * 核心领域类型定义
 * 对应 Supabase 数据表（games / price_records / blacklist_rules / alert_logs / game_price_summary）
 * 及采集上报、过滤引擎、邮件告警、数字版同步等模块接口。
 */

export type PriceFormat = "physical" | "digital";
export type ItemCondition = "new" | "used";
export type BlacklistRuleType = "title_keyword" | "shop_keyword";
export type AlertStatus = "sent" | "mocked" | "failed" | "skipped_cooldown";
export type MailProvider = "resend" | "smtp";

export interface Game {
  id: string;
  title_zh: string;
  title_en: string;
  eshop_nsuid: string | null;
  pdd_keyword: string;
  cover_url: string | null;
  min_valid_price_cny: number;
  is_active: boolean;
  created_at: string;
}

export interface PriceRecord {
  id: string;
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

export interface BlacklistRule {
  id: string;
  rule_type: BlacklistRuleType;
  keyword: string;
  is_active: boolean;
  created_at: string;
}

export interface AlertLog {
  id: string;
  game_id: string;
  format: PriceFormat;
  previous_low_cny: number | null;
  new_low_cny: number;
  channel: string;
  status: AlertStatus;
  sent_at: string;
}

export interface AlertLogWithGame extends AlertLog {
  games?: {
    title_zh: string;
    title_en: string;
  } | null;
}

export interface GamePriceSummary {
  game_id: string;
  title_zh: string;
  title_en: string;
  eshop_nsuid: string | null;
  pdd_keyword: string;
  cover_url: string | null;
  min_valid_price_cny: number;
  is_active: boolean;
  created_at: string;
  // 实体卡带
  current_physical_price_cny: number | null;
  current_physical_shop: string | null;
  current_physical_title: string | null;
  current_physical_url: string | null;
  current_physical_captured_at: string | null;
  hist_physical_low_cny: number | null;
  physical_record_count: number;
  is_physical_at_low: boolean;
  // 数字版
  current_digital_price_cny: number | null;
  current_digital_region: string | null;
  current_digital_original_price: number | null;
  current_digital_currency: string | null;
  current_digital_url: string | null;
  current_digital_captured_at: string | null;
  hist_digital_low_cny: number | null;
  hist_digital_low_region: string | null;
  digital_record_count: number;
  is_digital_at_low: boolean;
  // 综合
  best_current_price_cny: number | null;
  last_updated_at: string | null;
}

/** 安卓端或测试脚本上报的单条实体商品数据 */
export interface PhysicalIngestItem {
  /** 游戏 UUID（优先匹配） */
  game_id?: string;
  /** 备选匹配字段：游戏中文名、拼多多关键词或 NSUID（便于安卓端按关键词上报） */
  game_title?: string;
  pdd_keyword?: string;
  eshop_nsuid?: string;
  /** 商品标题 */
  item_title: string;
  /** 店铺名称 */
  shop_name?: string | null;
  /** 人民币价格 */
  price_cny: number;
  /** 原价（可选，默认与 price_cny 一致） */
  original_price?: number;
  /** 币种（默认 CNY） */
  currency?: string;
  /** 成色（默认 new，非 new 会被过滤引擎拦截） */
  condition?: ItemCondition | string;
  /** 平台标识（默认 pdd_subsidy） */
  platform?: string;
  /** 商品链接 */
  product_url?: string | null;
  /** 采集时间 ISO 字符串（默认服务端当前时间） */
  captured_at?: string;
}

export type FilterRejectCode =
  | "GAME_NOT_FOUND"
  | "GAME_INACTIVE"
  | "USED_CONDITION"
  | "INVALID_PRICE"
  | "TITLE_BLACKLIST"
  | "SHOP_BLACKLIST"
  | "BELOW_MIN_VALID_PRICE";

export interface FilterEvaluation {
  passed: boolean;
  code?: FilterRejectCode;
  reason?: string;
  matchedKeyword?: string;
}

export interface FilteredItemDetail {
  index: number;
  item_title: string;
  shop_name: string | null;
  price_cny: number;
  code: FilterRejectCode;
  reason: string;
  matched_keyword?: string;
}

export interface AlertTriggerDetail {
  game_id: string;
  game_title: string;
  format: PriceFormat;
  previous_low_cny: number;
  new_low_cny: number;
  channel: string;
  status: AlertStatus;
  reason?: string;
}

export interface PhysicalIngestResult {
  received: number;
  filtered: number;
  inserted: number;
  alerts_triggered: number;
  filtered_details: FilteredItemDetail[];
  alert_details: AlertTriggerDetail[];
}

export interface EshopPriceQuote {
  game_id: string;
  nsuid: string;
  region: string;
  item_title: string;
  original_price: number;
  regular_price: number;
  is_on_sale: boolean;
  currency: string;
  product_url: string;
  source: "nintendo_api" | "mock";
  captured_at: string;
}

export interface DigitalSyncResult {
  mode: "live" | "mock" | "mixed";
  regions: string[];
  games_checked: number;
  quotes_fetched: number;
  inserted: number;
  alerts_triggered: number;
  fx_source: "live" | "fallback";
  errors: string[];
  alert_details: AlertTriggerDetail[];
}

export interface PriceAlertPayload {
  gameId: string;
  gameTitleZh: string;
  gameTitleEn: string;
  format: PriceFormat;
  region: string;
  previousLowCny: number;
  newLowCny: number;
  shopName?: string | null;
  itemTitle: string;
  productUrl?: string | null;
  capturedAt: string;
}

export interface MailSendResult {
  channel: "resend" | "smtp" | "mock";
  status: "sent" | "mocked" | "failed";
  messageId?: string;
  error?: string;
}

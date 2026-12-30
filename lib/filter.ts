import type {
  BlacklistRule,
  FilterEvaluation,
  Game,
  PhysicalIngestItem,
} from "./types";

/**
 * 数据清洗与防误报引擎（高内聚纯函数模块，无数据库副作用，便于单元测试与规则扩展）
 *
 * 校验流水线顺序：
 * 1. 游戏启用状态校验
 * 2. 成色校验（仅接收全新 new，拒绝二手 used 等）
 * 3. 价格合法性校验（有限正数）
 * 4. 商品标题关键词黑名单（防二手、防租赁、防空盒、防配件、防攻略等）
 * 5. 店铺名关键词黑名单（防二手回收店、配件店等）
 * 6. 游戏级最低合理价阈值校验（min_valid_price_cny），兜底拦截低价配件污染史低
 */

/** 内置兜底黑名单（用于无数据库单测或参考初始化，线上优先使用数据库 blacklist_rules 表） */
export const DEFAULT_TITLE_BLACKLIST_KEYWORDS: readonly string[] = [
  "二手",
  "闲置",
  "租",
  "出租",
  "租赁",
  "回血",
  "散装",
  "裸卡",
  "仅盒",
  "空盒",
  "卡盒",
  "收纳盒",
  "保护壳",
  "贴纸",
  "痛贴",
  "手柄",
  "攻略",
  "定金",
  "补差价",
  "账号",
  "兑换码",
  "amiibo",
];

export const DEFAULT_SHOP_BLACKLIST_KEYWORDS: readonly string[] = [
  "二手",
  "回收",
  "租赁",
  "配件",
];

/**
 * 文本归一化处理：全角转半角 + 小写化 + 去除多余空白，提升中文/英文混合标题匹配准确度
 */
export function normalizeMatchText(input: string | null | undefined): string {
  if (!input) return "";
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 评估单条实体商品上报记录是否允许入库
 */
export function evaluatePhysicalItem(
  item: Pick<
    PhysicalIngestItem,
    "item_title" | "shop_name" | "price_cny" | "condition"
  >,
  game: Pick<Game, "title_zh" | "min_valid_price_cny" | "is_active">,
  rules: Pick<BlacklistRule, "rule_type" | "keyword" | "is_active">[]
): FilterEvaluation {
  // 1. 游戏监控状态校验
  if (!game.is_active) {
    return {
      passed: false,
      code: "GAME_INACTIVE",
      reason: `游戏《${game.title_zh}》当前已暂停监控`,
    };
  }

  // 2. 成色校验（仅允许全新卡带）
  const normalizedCondition = normalizeMatchText(item.condition ?? "new");
  if (normalizedCondition !== "new") {
    return {
      passed: false,
      code: "USED_CONDITION",
      reason: `非全新成色（condition=${item.condition ?? "unknown"}），已拦截`,
    };
  }

  // 3. 基础价格数值校验
  const priceCny = Number(item.price_cny);
  if (!Number.isFinite(priceCny) || priceCny <= 0) {
    return {
      passed: false,
      code: "INVALID_PRICE",
      reason: `商品价格异常（price_cny=${String(item.price_cny)}）`,
    };
  }

  const activeRules = rules.filter((r) => r.is_active && r.keyword.trim());

  // 4. 标题关键词黑名单过滤
  const normalizedTitle = normalizeMatchText(item.item_title);
  for (const rule of activeRules) {
    if (rule.rule_type !== "title_keyword") continue;
    const kw = normalizeMatchText(rule.keyword);
    if (kw && normalizedTitle.includes(kw)) {
      return {
        passed: false,
        code: "TITLE_BLACKLIST",
        reason: `标题命中黑名单关键词「${rule.keyword}」`,
        matchedKeyword: rule.keyword,
      };
    }
  }

  // 5. 店铺名关键词黑名单过滤
  const normalizedShop = normalizeMatchText(item.shop_name);
  if (normalizedShop) {
    for (const rule of activeRules) {
      if (rule.rule_type !== "shop_keyword") continue;
      const kw = normalizeMatchText(rule.keyword);
      if (kw && normalizedShop.includes(kw)) {
        return {
          passed: false,
          code: "SHOP_BLACKLIST",
          reason: `店铺名命中黑名单关键词「${rule.keyword}」`,
          matchedKeyword: rule.keyword,
        };
      }
    }
  }

  // 6. 游戏级最低合理价阈值校验
  const minValidPrice = Number(game.min_valid_price_cny);
  if (Number.isFinite(minValidPrice) && priceCny < minValidPrice) {
    return {
      passed: false,
      code: "BELOW_MIN_VALID_PRICE",
      reason: `价格 ¥${priceCny.toFixed(2)} 低于《${game.title_zh}》最低合理价阈值 ¥${minValidPrice.toFixed(2)}（疑似配件或引流异常价）`,
    };
  }

  return { passed: true };
}

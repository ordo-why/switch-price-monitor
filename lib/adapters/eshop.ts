import { isEshopMockForced } from "../env";
import type { EshopPriceQuote, Game } from "../types";

/**
 * Nintendo eShop 多区服数字版抓取 Adapter
 *
 * 架构说明：
 * - 统一定义 EshopPriceAdapter 接口，后续如需替换为 DekuDeals / Jump / 自建代理，
 *   只需新增实现类并在 createEshopAdapter() 中切换，无需修改同步主流程与数据库逻辑。
 * - 默认实现调用任天堂官方公开价格查询接口：
 *   https://api.ec.nintendo.com/v1/price?country=<REGION>&lang=en&ids=<NSUID_LIST>
 * - 支持通过环境变量 ESHOP_USE_MOCK=true 或调用参数 forceMock=true 切换至模拟数据源，
 *   同时对单个区服请求失败提供容错提示，保证本地调试开箱即用。
 */

export interface EshopAdapterOptions {
  forceMock?: boolean;
  /** 当真实 API 无法访问（例如离线环境）时，是否自动回退 Mock 报价 */
  fallbackToMockOnFailure?: boolean;
}

export interface EshopFetchBatchResult {
  quotes: EshopPriceQuote[];
  errors: string[];
  usedLive: boolean;
  usedMock: boolean;
}

export interface EshopPriceAdapter {
  readonly name: string;
  fetchPrices(
    games: Pick<Game, "id" | "title_zh" | "title_en" | "eshop_nsuid">[],
    regions: string[],
    options?: EshopAdapterOptions
  ): Promise<EshopFetchBatchResult>;
}

/** 各区服默认币种与官方商店链接模板 */
const REGION_META: Record<
  string,
  { currency: string; lang: string; urlTemplate: (nsuid: string) => string }
> = {
  HK: {
    currency: "HKD",
    lang: "zh",
    urlTemplate: (id) => `https://ec.nintendo.com/HK/zh/titles/${id}`,
  },
  JP: {
    currency: "JPY",
    lang: "ja",
    urlTemplate: (id) => `https://store-jp.nintendo.com/item/software/D${id}`,
  },
  US: {
    currency: "USD",
    lang: "en",
    urlTemplate: (id) => `https://ec.nintendo.com/US/en/titles/${id}`,
  },
  MX: {
    currency: "MXN",
    lang: "es",
    urlTemplate: (id) => `https://ec.nintendo.com/MX/es/titles/${id}`,
  },
  AU: {
    currency: "AUD",
    lang: "en",
    urlTemplate: (id) => `https://ec.nintendo.com/AU/en/titles/${id}`,
  },
  ZA: {
    currency: "ZAR",
    lang: "en",
    urlTemplate: (id) => `https://ec.nintendo.com/ZA/en/titles/${id}`,
  },
  GB: {
    currency: "GBP",
    lang: "en",
    urlTemplate: (id) => `https://ec.nintendo.com/GB/en/titles/${id}`,
  },
  CA: {
    currency: "CAD",
    lang: "en",
    urlTemplate: (id) => `https://ec.nintendo.com/CA/en/titles/${id}`,
  },
  KR: {
    currency: "KRW",
    lang: "ko",
    urlTemplate: (id) => `https://ec.nintendo.com/KR/ko/titles/${id}`,
  },
};

function getRegionMeta(region: string) {
  const code = region.toUpperCase();
  return (
    REGION_META[code] ?? {
      currency: "USD",
      lang: "en",
      urlTemplate: (id: string) =>
        `https://ec.nintendo.com/${code}/en/titles/${id}`,
    }
  );
}

/** 根据 NSUID + 区服生成稳定的模拟价格（支持随机小幅促销波动，用于离线演示） */
function buildMockQuote(
  game: Pick<Game, "id" | "title_zh" | "title_en" | "eshop_nsuid">,
  region: string,
  capturedAt: string
): EshopPriceQuote {
  const nsuid = game.eshop_nsuid ?? "70010000000000";
  const meta = getRegionMeta(region);

  // 各区服常见第一方定价基准（原币种）
  const basePriceByRegion: Record<string, number> = {
    HK: 429,
    JP: 6500,
    US: 59.99,
    MX: 1199,
    AU: 79.95,
    ZA: 1149,
    GB: 49.99,
    CA: 79.99,
    KR: 64800,
  };

  // 王国之泪属于 $69.99 档位，模拟更真实
  const tierFactor = nsuid === "70010000063714" ? 1.16 : 1.0;
  const regularPrice =
    Math.round((basePriceByRegion[region] ?? 59.99) * tierFactor * 100) / 100;

  // 确定性 + 轻微时间波动，模拟常见 7折 ~ 原价 区间
  const seed =
    Array.from(`${nsuid}-${region}`).reduce(
      (acc, ch) => acc + ch.charCodeAt(0),
      0
    ) % 10;
  const discountRate = seed <= 2 ? 0.72 : seed <= 5 ? 0.85 : 1.0;
  const salePrice = Math.round(regularPrice * discountRate * 100) / 100;

  return {
    game_id: game.id,
    nsuid,
    region,
    item_title: `${game.title_en} (${region})`,
    original_price: salePrice,
    regular_price: regularPrice,
    is_on_sale: salePrice < regularPrice,
    currency: meta.currency,
    product_url: meta.urlTemplate(nsuid),
    source: "mock",
    captured_at: capturedAt,
  };
}

interface NintendoPriceApiEntry {
  title_id?: number | string;
  sales_status?: string;
  regular_price?: {
    amount?: string;
    currency?: string;
    raw_value?: string;
  };
  discount_price?: {
    amount?: string;
    currency?: string;
    raw_value?: string;
  };
}

interface NintendoPriceApiResponse {
  personalized?: boolean;
  country?: string;
  prices?: NintendoPriceApiEntry[];
}

/**
 * 任天堂官方公开 eShop Price API Adapter（支持自动降级 Mock）
 */
export class NintendoPriceApiAdapter implements EshopPriceAdapter {
  readonly name = "NintendoPriceApiAdapter";

  async fetchPrices(
    games: Pick<Game, "id" | "title_zh" | "title_en" | "eshop_nsuid">[],
    regions: string[],
    options: EshopAdapterOptions = {}
  ): Promise<EshopFetchBatchResult> {
    const validGames = games.filter((g) => Boolean(g.eshop_nsuid?.trim()));
    const capturedAt = new Date().toISOString();

    if (validGames.length === 0) {
      return { quotes: [], errors: [], usedLive: false, usedMock: false };
    }

    const forceMock = options.forceMock ?? isEshopMockForced();
    const fallbackToMock = options.fallbackToMockOnFailure ?? false;

    if (forceMock) {
      const quotes: EshopPriceQuote[] = [];
      for (const region of regions) {
        for (const game of validGames) {
          quotes.push(buildMockQuote(game, region.toUpperCase(), capturedAt));
        }
      }
      return { quotes, errors: [], usedLive: false, usedMock: true };
    }

    const gameByNsuid = new Map(
      validGames.map((g) => [g.eshop_nsuid!.trim(), g])
    );
    const nsuidList = Array.from(gameByNsuid.keys());

    const quotes: EshopPriceQuote[] = [];
    const errors: string[] = [];
    let usedLive = false;
    let usedMock = false;

    // 按区服批量查询（任天堂接口单次最多支持 50 个 NSUID）
    for (const rawRegion of regions) {
      const region = rawRegion.trim().toUpperCase();
      const meta = getRegionMeta(region);

      // 每批最多 50 个 ID
      for (let i = 0; i < nsuidList.length; i += 50) {
        const chunk = nsuidList.slice(i, i + 50);
        const endpoint = new URL("https://api.ec.nintendo.com/v1/price");
        endpoint.searchParams.set("country", region);
        endpoint.searchParams.set("lang", meta.lang);
        endpoint.searchParams.set("ids", chunk.join(","));

        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 8000);
          const res = await fetch(endpoint.toString(), {
            signal: controller.signal,
            cache: "no-store",
            headers: {
              Accept: "application/json",
              "User-Agent": "SwitchPriceMonitor/1.0",
            },
          });
          clearTimeout(timer);

          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }

          const payload = (await res.json()) as NintendoPriceApiResponse;
          const entries = payload.prices ?? [];

          for (const entry of entries) {
            const titleId = String(entry.title_id ?? "").trim();
            const game = gameByNsuid.get(titleId);
            if (!game) continue;

            const regularRaw = Number(entry.regular_price?.raw_value);
            const discountRaw = Number(entry.discount_price?.raw_value);
            const hasRegular = Number.isFinite(regularRaw) && regularRaw > 0;
            const hasDiscount = Number.isFinite(discountRaw) && discountRaw > 0;

            if (!hasRegular && !hasDiscount) {
              continue;
            }

            const effectivePrice = hasDiscount ? discountRaw : regularRaw;
            const regularPrice = hasRegular ? regularRaw : effectivePrice;
            const currency = (
              entry.discount_price?.currency ||
              entry.regular_price?.currency ||
              meta.currency
            ).toUpperCase();

            quotes.push({
              game_id: game.id,
              nsuid: titleId,
              region,
              item_title: `${game.title_en} (${region})`,
              original_price: effectivePrice,
              regular_price: regularPrice,
              is_on_sale: hasDiscount && discountRaw < regularPrice,
              currency,
              product_url: meta.urlTemplate(titleId),
              source: "nintendo_api",
              captured_at: capturedAt,
            });
            usedLive = true;
          }
        } catch (err) {
          const msg = `[eShop:${region}] 实时抓取失败: ${
            err instanceof Error ? err.message : String(err)
          }`;
          errors.push(msg);

          if (fallbackToMock) {
            for (const nsuid of chunk) {
              const game = gameByNsuid.get(nsuid);
              if (game) {
                quotes.push(buildMockQuote(game, region, capturedAt));
                usedMock = true;
              }
            }
          }
        }
      }
    }

    return { quotes, errors, usedLive, usedMock };
  }
}

/**
 * 工厂函数：统一返回当前启用的 eShop Adapter
 * 后续若切换为其他第三方数据源，仅需修改此处返回值即可。
 */
export function getEshopAdapter(): EshopPriceAdapter {
  return new NintendoPriceApiAdapter();
}

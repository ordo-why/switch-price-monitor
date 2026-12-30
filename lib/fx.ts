import { getFxApiUrl } from "./env";

/**
 * 汇率换算模块
 * 负责将 Nintendo eShop 各区服原币种价格统一折算为人民币（CNY）。
 * 优先请求开放汇率接口（10 分钟内存缓存），网络异常时自动回退内置参考汇率。
 */

export interface FxRateTable {
  /** key 为 ISO 货币代码，value 表示 1 单位外币等于多少人民币（CNY） */
  cnyPerUnit: Record<string, number>;
  source: "live" | "fallback";
  fetchedAt: number;
}

/** 离线兜底参考汇率（1 外币 ≈ X CNY） */
const FALLBACK_CNY_PER_UNIT: Record<string, number> = {
  CNY: 1,
  HKD: 0.93,
  JPY: 0.0475,
  USD: 7.24,
  MXN: 0.355,
  AUD: 4.65,
  ZAR: 0.39,
  EUR: 7.82,
  GBP: 9.18,
  CAD: 5.15,
  KRW: 0.0051,
  TWD: 0.225,
  NZD: 4.25,
  PLN: 1.82,
  BRL: 1.25,
};

const CACHE_TTL_MS = 10 * 60 * 1000;
let cachedRates: FxRateTable | null = null;

/**
 * 获取最新汇率表（优先实时拉取，失败优雅降级）
 */
export async function getFxRates(): Promise<FxRateTable> {
  if (cachedRates && Date.now() - cachedRates.fetchedAt < CACHE_TTL_MS) {
    return cachedRates;
  }

  const fxUrl = getFxApiUrl();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(fxUrl, {
      signal: controller.signal,
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`FX API HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      result?: string;
      rates?: Record<string, number>;
    };

    if (!data.rates || typeof data.rates !== "object") {
      throw new Error("FX API 响应缺少 rates 字段");
    }

    // open.er-api.com/v6/latest/CNY 返回的是 1 CNY = X 外币，需取倒数换算为 1 外币 = Y CNY
    const cnyPerUnit: Record<string, number> = { ...FALLBACK_CNY_PER_UNIT };
    for (const [currency, perCny] of Object.entries(data.rates)) {
      if (typeof perCny === "number" && Number.isFinite(perCny) && perCny > 0) {
        cnyPerUnit[currency.toUpperCase()] = 1 / perCny;
      }
    }
    cnyPerUnit.CNY = 1;

    cachedRates = {
      cnyPerUnit,
      source: "live",
      fetchedAt: Date.now(),
    };
    return cachedRates;
  } catch (err) {
    console.warn(
      `[FX] 实时汇率拉取失败，已降级使用内置参考汇率:`,
      err instanceof Error ? err.message : String(err)
    );
    cachedRates = {
      cnyPerUnit: { ...FALLBACK_CNY_PER_UNIT },
      source: "fallback",
      fetchedAt: Date.now(),
    };
    return cachedRates;
  }
}

/**
 * 将原币种金额换算为人民币并保留两位小数
 */
export function convertToCny(
  amount: number,
  currency: string,
  rates: FxRateTable
): number {
  const code = currency.trim().toUpperCase();
  const multiplier = rates.cnyPerUnit[code] ?? FALLBACK_CNY_PER_UNIT[code];
  if (!multiplier || !Number.isFinite(amount)) {
    throw new Error(`暂不支持该币种汇率换算：${code}`);
  }
  return Math.round(amount * multiplier * 100) / 100;
}

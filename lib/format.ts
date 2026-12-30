/**
 * 前端通用金额、区服与日期时间格式化工具
 */

export const ESHOP_REGION_LABELS: Record<string, string> = {
  CN: "国区",
  HK: "港服",
  JP: "日服",
  US: "美服",
  MX: "墨西哥服",
  AU: "澳服",
  ZA: "南非服",
  GB: "英服",
  CA: "加服",
  KR: "韩服",
  EU: "欧服",
};

export function getRegionLabel(region: string | null | undefined): string {
  if (!region) return "-";
  const code = region.toUpperCase();
  const zh = ESHOP_REGION_LABELS[code];
  return zh ? `${code} ${zh}` : code;
}

export function formatCny(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "--";
  }
  return `¥${value.toFixed(2).replace(/\.00$/, "")}`;
}

export function formatOriginalPrice(
  amount: number | null | undefined,
  currency: string | null | undefined
): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return "--";
  }
  const code = (currency || "CNY").toUpperCase();
  const formatted =
    code === "JPY" || code === "KRW"
      ? Math.round(amount).toLocaleString("zh-CN")
      : amount.toFixed(2).replace(/\.00$/, "");
  return `${code} ${formatted}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "暂无记录";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function formatFullDateTime(iso: string | null | undefined): string {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

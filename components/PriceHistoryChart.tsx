"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatCny,
  formatFullDateTime,
  formatOriginalPrice,
  getRegionLabel,
} from "@/lib/format";
import type { PriceRecord } from "@/lib/types";

interface PriceHistoryChartProps {
  records: PriceRecord[];
  minValidPriceCny: number;
  histPhysicalLowCny: number | null;
}

type RangeKey = "7d" | "30d" | "all";
type ChannelMode = "both" | "physical" | "digital";

interface ChartPoint {
  bucketKey: string;
  label: string;
  timestamp: number;
  physicalPrice: number | null;
  physicalShop: string | null;
  physicalTime: string | null;
  digitalPrice: number | null;
  digitalRegion: string | null;
  digitalOriginal: string | null;
  digitalTime: string | null;
}

function formatBucketKey(iso: string, hourly: boolean): { key: string; label: string } {
  const d = new Date(iso);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  if (!hourly) {
    const yyyy = d.getFullYear();
    return { key: `${yyyy}-${mm}-${dd}`, label: `${mm}/${dd}` };
  }
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return {
    key: `${d.getFullYear()}-${mm}-${dd} ${hh}:${min}`,
    label: `${mm}/${dd} ${hh}:${min}`,
  };
}

export function PriceHistoryChart({
  records,
  minValidPriceCny,
  histPhysicalLowCny,
}: PriceHistoryChartProps) {
  const [range, setRange] = useState<RangeKey>("all");
  const [channel, setChannel] = useState<ChannelMode>("both");

  const chartData = useMemo<ChartPoint[]>(() => {
    if (records.length === 0) return [];

    const validTimestamps = records
      .map((r) => new Date(r.captured_at).getTime())
      .filter((ts) => Number.isFinite(ts));
    if (validTimestamps.length === 0) return [];

    const latestRecordMs = Math.max(...validTimestamps);
    const cutoffMs =
      range === "7d"
        ? latestRecordMs - 7 * 24 * 60 * 60 * 1000
        : range === "30d"
          ? latestRecordMs - 30 * 24 * 60 * 60 * 1000
          : 0;

    const filtered = records.filter((r) => {
      const ts = new Date(r.captured_at).getTime();
      if (!Number.isFinite(ts) || ts < cutoffMs) return false;
      if (r.format === "physical" && r.condition !== "new") return false;
      return true;
    });

    if (filtered.length === 0) return [];

    // 若全部点都在 3 天内，按小时/分钟聚合以便看清单日波动；否则按日取双渠道最低价
    const timestamps = filtered.map((r) => new Date(r.captured_at).getTime());
    const spanMs = Math.max(...timestamps) - Math.min(...timestamps);
    const useHourly = spanMs <= 3 * 24 * 60 * 60 * 1000;

    const bucketMap = new Map<string, ChartPoint>();

    for (const r of filtered) {
      const ts = new Date(r.captured_at).getTime();
      const { key, label } = formatBucketKey(r.captured_at, useHourly);
      let point = bucketMap.get(key);

      if (!point) {
        point = {
          bucketKey: key,
          label,
          timestamp: ts,
          physicalPrice: null,
          physicalShop: null,
          physicalTime: null,
          digitalPrice: null,
          digitalRegion: null,
          digitalOriginal: null,
          digitalTime: null,
        };
        bucketMap.set(key, point);
      }

      if (r.format === "physical") {
        if (point.physicalPrice === null || r.price_cny < point.physicalPrice) {
          point.physicalPrice = r.price_cny;
          point.physicalShop = r.shop_name;
          point.physicalTime = r.captured_at;
        }
      } else {
        if (point.digitalPrice === null || r.price_cny < point.digitalPrice) {
          point.digitalPrice = r.price_cny;
          point.digitalRegion = r.region;
          point.digitalOriginal = formatOriginalPrice(
            r.original_price,
            r.currency
          );
          point.digitalTime = r.captured_at;
        }
      }
    }

    return Array.from(bucketMap.values()).sort(
      (a, b) => a.timestamp - b.timestamp
    );
  }, [records, range]);

  const yDomain = useMemo<[number, number]>(() => {
    const values: number[] = [];
    for (const p of chartData) {
      if (channel !== "digital" && p.physicalPrice !== null) {
        values.push(p.physicalPrice);
      }
      if (channel !== "physical" && p.digitalPrice !== null) {
        values.push(p.digitalPrice);
      }
    }
    if (values.length === 0) return [0, 400];
    const min = Math.min(...values, minValidPriceCny > 0 ? minValidPriceCny : Infinity);
    const max = Math.max(...values);
    const lowBound = Math.max(0, Math.floor((min - 25) / 10) * 10);
    const highBound = Math.ceil((max + 25) / 10) * 10;
    return [lowBound, highBound];
  }, [chartData, channel, minValidPriceCny]);

  return (
    <section className="surface-card rounded-2xl p-5 sm:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#18181b]">
            历史价格走势（CNY）
          </h2>
          <p className="mt-0.5 text-xs text-[#78716c]">
            实体卡带按日取拼多多全新最低价，数字版按日取全区服最低折合人民币价
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#e5e2db] bg-[#f6f5f2] p-0.5 text-xs">
            {(
              [
                { id: "both", label: "双渠道对比" },
                { id: "physical", label: "仅实体" },
                { id: "digital", label: "仅数字" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setChannel(opt.id)}
                className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
                  channel === opt.id
                    ? "bg-white text-[#18181b] shadow-xs"
                    : "text-[#57534e] hover:text-[#18181b]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border border-[#e5e2db] bg-[#f6f5f2] p-0.5 text-xs">
            {(
              [
                { id: "7d", label: "近 7 天" },
                { id: "30d", label: "近 30 天" },
                { id: "all", label: "全部" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
                  range === opt.id
                    ? "bg-white text-[#18181b] shadow-xs"
                    : "text-[#57534e] hover:text-[#18181b]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="mt-6 flex h-72 items-center justify-center rounded-xl border border-dashed border-[#d4d0c7] bg-[#faf9f6] text-sm text-[#78716c]">
          该时间范围内暂无有效价格采集记录
        </div>
      ) : (
        <div className="mt-6 h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 12, right: 20, left: 4, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#ece9e2" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: "#78716c" }}
                tickLine={false}
                axisLine={{ stroke: "#e5e2db" }}
                dy={6}
              />
              <YAxis
                domain={yDomain}
                tick={{ fontSize: 12, fill: "#78716c" }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `¥${v}`}
                width={56}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const point = payload[0]?.payload as ChartPoint | undefined;
                  if (!point) return null;

                  return (
                    <div className="rounded-xl border border-[#e5e2db] bg-white/95 p-3 shadow-lg backdrop-blur-xs text-xs">
                      <div className="font-semibold text-[#18181b]">
                        {point.bucketKey}
                      </div>
                      <div className="mt-2 space-y-2">
                        {point.physicalPrice !== null && channel !== "digital" && (
                          <div className="flex flex-col">
                            <span className="font-semibold text-[#e60012]">
                              实体卡带：{formatCny(point.physicalPrice)}
                            </span>
                            {point.physicalShop && (
                              <span className="text-[11px] text-[#78716c]">
                                店铺：{point.physicalShop}
                              </span>
                            )}
                            {point.physicalTime && (
                              <span className="text-[10px] text-[#a8a29e]">
                                {formatFullDateTime(point.physicalTime)}
                              </span>
                            )}
                          </div>
                        )}
                        {point.digitalPrice !== null && channel !== "physical" && (
                          <div className="flex flex-col">
                            <span className="font-semibold text-[#0e7490]">
                              数字版：{formatCny(point.digitalPrice)}
                            </span>
                            {point.digitalRegion && (
                              <span className="text-[11px] text-[#78716c]">
                                {getRegionLabel(point.digitalRegion)} ·{" "}
                                {point.digitalOriginal}
                              </span>
                            )}
                            {point.digitalTime && (
                              <span className="text-[10px] text-[#a8a29e]">
                                {formatFullDateTime(point.digitalTime)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }}
              />

              {minValidPriceCny > 0 && channel !== "digital" && (
                <ReferenceLine
                  y={minValidPriceCny}
                  stroke="#a8a29e"
                  strokeDasharray="4 4"
                  label={{
                    value: `合理价下限 ¥${minValidPriceCny}`,
                    position: "insideBottomRight",
                    fill: "#78716c",
                    fontSize: 11,
                  }}
                />
              )}

              {histPhysicalLowCny !== null && channel !== "digital" && (
                <ReferenceLine
                  y={histPhysicalLowCny}
                  stroke="#fca5a5"
                  strokeDasharray="2 4"
                />
              )}

              {channel !== "digital" && (
                <Line
                  type="monotone"
                  dataKey="physicalPrice"
                  name="拼多多全新实体 (CNY)"
                  stroke="#e60012"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#e60012", strokeWidth: 2, stroke: "#ffffff" }}
                  activeDot={{ r: 6 }}
                  connectNulls
                />
              )}

              {channel !== "physical" && (
                <Line
                  type="monotone"
                  dataKey="digitalPrice"
                  name="eShop 多区最低数字版 (CNY)"
                  stroke="#0e7490"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#0e7490", strokeWidth: 2, stroke: "#ffffff" }}
                  activeDot={{ r: 6 }}
                  connectNulls
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Disc3,
  ExternalLink,
  Flame,
  Globe,
  ShieldAlert,
  Store,
} from "lucide-react";
import {
  formatCny,
  formatFullDateTime,
  formatOriginalPrice,
  getRegionLabel,
} from "@/lib/format";
import type { GamePriceSummary, PriceRecord } from "@/lib/types";
import { PriceHistoryChart } from "./PriceHistoryChart";

interface GameDetailClientProps {
  summary: GamePriceSummary;
  records: PriceRecord[];
}

type RecordFilter = "all" | "physical" | "digital";

export function GameDetailClient({ summary, records }: GameDetailClientProps) {
  const [recordFilter, setRecordFilter] = useState<RecordFilter>("all");

  // 按区服聚合每个区服最新一条数字版价格，便于横向比价
  const latestByRegion = useMemo(() => {
    const map = new Map<string, PriceRecord>();
    for (const r of records) {
      if (r.format !== "digital") continue;
      const existing = map.get(r.region);
      if (
        !existing ||
        new Date(r.captured_at).getTime() >=
          new Date(existing.captured_at).getTime()
      ) {
        map.set(r.region, r);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.price_cny - b.price_cny);
  }, [records]);

  // 明细表格按采集时间倒序
  const filteredRecords = useMemo(() => {
    const list = records.filter((r) => {
      if (recordFilter === "all") return true;
      return r.format === recordFilter;
    });
    return [...list].sort(
      (a, b) =>
        new Date(b.captured_at).getTime() - new Date(a.captured_at).getTime()
    );
  }, [records, recordFilter]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div>
        <Link
          href="/"
          id="back-to-overview-link"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#57534e] transition-colors hover:text-[#18181b]"
        >
          <ArrowLeft className="h-4 w-4" />
          返回价格总览
        </Link>
      </div>

      {/* 游戏信息主卡片 */}
      <section className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-6 md:flex-row">
          <div className="h-52 w-36 shrink-0 overflow-hidden rounded-xl border border-[#e5e2db] bg-[#18181b] self-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={summary.cover_url || "/covers/default-switch.svg"}
              alt={summary.title_zh}
              className="h-full w-full object-cover"
            />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-[#18181b] sm:text-3xl">
                {summary.title_zh}
              </h1>
              {(summary.is_physical_at_low || summary.is_digital_at_low) && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#e60012] px-3 py-0.5 text-xs font-bold text-white">
                  <Flame className="h-3.5 w-3.5" />
                  当前触及史低
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-[#78716c]">{summary.title_en}</p>

            <div className="mt-3 flex flex-wrap gap-2 text-xs text-[#57534e]">
              <span className="rounded-md bg-[#f1efe9] px-2.5 py-1 font-mono">
                NSUID: {summary.eshop_nsuid || "未配置"}
              </span>
              <span className="rounded-md bg-[#f1efe9] px-2.5 py-1">
                拼多多关键词：{summary.pdd_keyword}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-[#f1efe9] px-2.5 py-1">
                <ShieldAlert className="h-3.5 w-3.5 text-[#78716c]" />
                实体合理价门槛 ≥ {formatCny(summary.min_valid_price_cny)}
              </span>
            </div>

            {/* 双渠道现价 vs 史低对比 */}
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#ebe8e1] bg-[#faf9f6] p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534e]">
                    <Disc3 className="h-4 w-4 text-[#e60012]" />
                    拼多多百亿补贴 · 全新实体卡带
                  </span>
                  {summary.is_physical_at_low && (
                    <span className="rounded bg-[#fef2f2] px-2 py-0.5 text-[11px] font-bold text-[#c4000f]">
                      实体史低
                    </span>
                  )}
                </div>

                <div className="tabular-price mt-2 flex items-baseline gap-3">
                  <span className="text-3xl font-extrabold text-[#18181b]">
                    {formatCny(summary.current_physical_price_cny)}
                  </span>
                  <span className="text-xs font-medium text-[#78716c]">
                    历史最低 {formatCny(summary.hist_physical_low_cny)}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[#78716c]">
                  <span className="inline-flex items-center gap-1 truncate">
                    <Store className="h-3.5 w-3.5 shrink-0" />
                    {summary.current_physical_shop || "暂无实体上报"}
                  </span>
                  {summary.current_physical_url && (
                    <a
                      href={summary.current_physical_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#e60012] hover:underline"
                    >
                      商品链接
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#e2eff2] bg-[#f4fafb] p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#155e75]">
                    <Globe className="h-4 w-4 text-[#0e7490]" />
                    Nintendo eShop · 多区服数字版
                  </span>
                  {summary.is_digital_at_low && (
                    <span className="rounded bg-[#ecfeff] px-2 py-0.5 text-[11px] font-bold text-[#0e7490]">
                      数字史低
                    </span>
                  )}
                </div>

                <div className="tabular-price mt-2 flex items-baseline gap-3">
                  <span className="text-3xl font-extrabold text-[#0e7490]">
                    {formatCny(summary.current_digital_price_cny)}
                  </span>
                  <span className="text-xs font-medium text-[#57534e]">
                    历史最低 {formatCny(summary.hist_digital_low_cny)}
                    {summary.hist_digital_low_region
                      ? ` (${summary.hist_digital_low_region})`
                      : ""}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[#57534e]">
                  <span className="font-mono">
                    {summary.current_digital_region
                      ? `${getRegionLabel(summary.current_digital_region)} · ${formatOriginalPrice(
                          summary.current_digital_original_price,
                          summary.current_digital_currency
                        )}`
                      : "尚未同步数字版"}
                  </span>
                  {summary.current_digital_url && (
                    <a
                      href={summary.current_digital_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#0e7490] hover:underline"
                    >
                      eShop 商店
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Recharts 价格走势折线图 */}
      <PriceHistoryChart
        records={records}
        minValidPriceCny={summary.min_valid_price_cny}
        histPhysicalLowCny={summary.hist_physical_low_cny}
      />

      {/* 多区服数字版横向比价栏 */}
      {latestByRegion.length > 0 && (
        <section className="surface-card rounded-2xl p-5 sm:p-6">
          <h2 className="text-base font-bold text-[#18181b]">
            各区服 eShop 最新数字价对比
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {latestByRegion.map((rec, idx) => (
              <div
                key={rec.region}
                className={`rounded-xl border p-3.5 ${
                  idx === 0
                    ? "border-[#99d5e2] bg-[#f0fafe]"
                    : "border-[#e5e2db] bg-[#faf9f6]"
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#18181b]">
                    {getRegionLabel(rec.region)}
                  </span>
                  {idx === 0 && (
                    <span className="rounded bg-[#0e7490] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      当前最便宜
                    </span>
                  )}
                </div>
                <div className="tabular-price mt-2 text-xl font-extrabold text-[#0e7490]">
                  {formatCny(rec.price_cny)}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[#78716c]">
                  {formatOriginalPrice(rec.original_price, rec.currency)}
                </div>
                {rec.product_url && (
                  <a
                    href={rec.product_url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#0e7490] hover:underline"
                  >
                    前往商店
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 近期有效采集记录表 */}
      <section className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-bold text-[#18181b]">
              近期有效采集记录（共 {filteredRecords.length} 条）
            </h2>
            <p className="mt-0.5 text-xs text-[#78716c]">
              以下均为已通过黑名单与合理价阈值校验的有效历史数据
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-[#e5e2db] bg-[#f6f5f2] p-0.5 text-xs">
            {(
              [
                { id: "all", label: "全部记录" },
                { id: "physical", label: "实体卡带" },
                { id: "digital", label: "数字版" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRecordFilter(opt.id)}
                className={`cursor-pointer rounded-md px-3 py-1 font-medium transition-colors ${
                  recordFilter === opt.id
                    ? "bg-white text-[#18181b] shadow-xs"
                    : "text-[#57534e] hover:text-[#18181b]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#e5e2db] text-xs font-semibold text-[#78716c]">
                <th className="py-2.5 pr-4">采集时间</th>
                <th className="py-2.5 pr-4">渠道 / 区服</th>
                <th className="py-2.5 pr-4">商品标题</th>
                <th className="py-2.5 pr-4">店铺 / 来源</th>
                <th className="py-2.5 pr-4 text-right">原币价格</th>
                <th className="py-2.5 pr-4 text-right">折合 CNY</th>
                <th className="py-2.5 text-right">链接</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efede7] text-xs">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-sm text-[#78716c]"
                  >
                    暂无采集记录
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#faf9f6]">
                    <td className="whitespace-nowrap py-3 pr-4 font-mono text-[#57534e]">
                      {formatFullDateTime(rec.captured_at)}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4">
                      {rec.format === "physical" ? (
                        <span className="inline-flex items-center rounded-md bg-[#fef2f2] px-2 py-0.5 font-semibold text-[#c4000f]">
                          实体 · {rec.region}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md bg-[#ecfeff] px-2 py-0.5 font-semibold text-[#0e7490]">
                          数字 · {rec.region}
                        </span>
                      )}
                    </td>
                    <td className="max-w-xs truncate py-3 pr-4 font-medium text-[#18181b]">
                      {rec.item_title}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-[#57534e]">
                      {rec.shop_name || rec.platform}
                    </td>
                    <td className="tabular-price whitespace-nowrap py-3 pr-4 text-right font-mono text-[#57534e]">
                      {formatOriginalPrice(rec.original_price, rec.currency)}
                    </td>
                    <td className="tabular-price whitespace-nowrap py-3 pr-4 text-right font-bold text-[#18181b]">
                      {formatCny(rec.price_cny)}
                    </td>
                    <td className="whitespace-nowrap py-3 text-right">
                      {rec.product_url ? (
                        <a
                          href={rec.product_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#18181b] hover:text-[#e60012]"
                        >
                          查看
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="text-[#a8a29e]">--</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

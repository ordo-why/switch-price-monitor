"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  Disc3,
  Flame,
  Globe,
  Search,
  Sparkles,
  Store,
} from "lucide-react";
import {
  formatCny,
  formatDateTime,
  formatOriginalPrice,
  getRegionLabel,
} from "@/lib/format";
import type { GamePriceSummary } from "@/lib/types";

type FilterTab = "all" | "at_low" | "physical_cheaper" | "digital_cheaper";
type SortOption = "default" | "physical_asc" | "digital_asc" | "best_asc";

interface PriceOverviewClientProps {
  summaries: GamePriceSummary[];
  isAuthorizedAdmin: boolean;
}

export function PriceOverviewClient({
  summaries,
  isAuthorizedAdmin,
}: PriceOverviewClientProps) {
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [sortBy, setSortBy] = useState<SortOption>("default");

  const stats = useMemo(() => {
    const atLowCount = summaries.filter(
      (g) => g.is_physical_at_low || g.is_digital_at_low
    ).length;

    const physicalPrices = summaries
      .filter((g) => g.current_physical_price_cny !== null)
      .sort(
        (a, b) =>
          (a.current_physical_price_cny ?? Infinity) -
          (b.current_physical_price_cny ?? Infinity)
      );

    const digitalPrices = summaries
      .filter((g) => g.current_digital_price_cny !== null)
      .sort(
        (a, b) =>
          (a.current_digital_price_cny ?? Infinity) -
          (b.current_digital_price_cny ?? Infinity)
      );

    return {
      total: summaries.length,
      atLowCount,
      lowestPhysical: physicalPrices[0] ?? null,
      lowestDigital: digitalPrices[0] ?? null,
    };
  }, [summaries]);

  const filteredSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();

    const list = summaries.filter((item) => {
      if (q) {
        const hit =
          item.title_zh.toLowerCase().includes(q) ||
          item.title_en.toLowerCase().includes(q) ||
          item.pdd_keyword.toLowerCase().includes(q) ||
          (item.eshop_nsuid ?? "").toLowerCase().includes(q);
        if (!hit) return false;
      }

      if (filterTab === "at_low") {
        return item.is_physical_at_low || item.is_digital_at_low;
      }
      if (filterTab === "physical_cheaper") {
        return (
          item.current_physical_price_cny !== null &&
          (item.current_digital_price_cny === null ||
            item.current_physical_price_cny <= item.current_digital_price_cny)
        );
      }
      if (filterTab === "digital_cheaper") {
        return (
          item.current_digital_price_cny !== null &&
          (item.current_physical_price_cny === null ||
            item.current_digital_price_cny < item.current_physical_price_cny)
        );
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === "physical_asc") {
      sorted.sort(
        (a, b) =>
          (a.current_physical_price_cny ?? Infinity) -
          (b.current_physical_price_cny ?? Infinity)
      );
    } else if (sortBy === "digital_asc") {
      sorted.sort(
        (a, b) =>
          (a.current_digital_price_cny ?? Infinity) -
          (b.current_digital_price_cny ?? Infinity)
      );
    } else if (sortBy === "best_asc") {
      sorted.sort(
        (a, b) =>
          (a.best_current_price_cny ?? Infinity) -
          (b.best_current_price_cny ?? Infinity)
      );
    }

    return sorted;
  }, [summaries, search, filterTab, sortBy]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* 顶部标题与核心 KPI 汇总条 */}
      <section className="flex flex-col gap-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#18181b] sm:text-3xl">
              Switch 双渠道价格总览
            </h1>
            <p className="mt-1.5 text-sm text-[#57534e]">
              同屏对比拼多多百亿补贴全新实体卡带与 Nintendo eShop 多区服数字版折合人民币价格
            </p>
          </div>

          {isAuthorizedAdmin && (
            <Link
              href="/admin"
              id="overview-go-admin-btn"
              className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-[#e60012] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#c4000f]"
            >
              管理监控清单与同步
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="surface-card rounded-xl px-4 py-3.5">
            <div className="text-xs font-medium text-[#78716c]">监控中游戏</div>
            <div className="tabular-price mt-1 text-2xl font-bold text-[#18181b]">
              {stats.total}
              <span className="ml-1 text-xs font-normal text-[#78716c]">款</span>
            </div>
          </div>

          <div className="surface-card rounded-xl px-4 py-3.5">
            <div className="text-xs font-medium text-[#78716c]">当前触及史低</div>
            <div className="tabular-price mt-1 flex items-baseline gap-1.5 text-2xl font-bold text-[#e60012]">
              {stats.atLowCount}
              <span className="text-xs font-normal text-[#78716c]">款正处史低</span>
            </div>
          </div>

          <div className="surface-card rounded-xl px-4 py-3.5">
            <div className="text-xs font-medium text-[#78716c]">实体卡带最低</div>
            <div className="tabular-price mt-1 text-2xl font-bold text-[#18181b]">
              {formatCny(stats.lowestPhysical?.current_physical_price_cny)}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[#78716c]">
              {stats.lowestPhysical?.title_zh ?? "等待上报"}
            </div>
          </div>

          <div className="surface-card rounded-xl px-4 py-3.5">
            <div className="text-xs font-medium text-[#78716c]">数字版最低</div>
            <div className="tabular-price mt-1 text-2xl font-bold text-[#0e7490]">
              {formatCny(stats.lowestDigital?.current_digital_price_cny)}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[#78716c]">
              {stats.lowestDigital
                ? `${stats.lowestDigital.title_zh} · ${getRegionLabel(
                    stats.lowestDigital.current_digital_region
                  )}`
                : "等待同步"}
            </div>
          </div>
        </div>
      </section>

      {/* 搜索、筛选与排序控制栏 */}
      <section className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "全部游戏" },
              { id: "at_low", label: "仅看史低" },
              { id: "physical_cheaper", label: "实体更划算" },
              { id: "digital_cheaper", label: "数字更划算" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              id={`filter-tab-${tab.id}`}
              onClick={() => setFilterTab(tab.id)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                filterTab === tab.id
                  ? "bg-[#18181b] text-white"
                  : "border border-[#e5e2db] bg-white text-[#57534e] hover:bg-[#f1efe9]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a8a29e]" />
            <input
              id="game-search-input"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索游戏名 / NSUID..."
              className="w-full rounded-lg border border-[#e5e2db] bg-white py-1.5 pl-9 pr-3 text-sm text-[#18181b] placeholder:text-[#a8a29e] focus:border-[#18181b] focus:outline-none sm:w-56"
            />
          </div>

          <select
            id="game-sort-select"
            aria-label="价格排序方式"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="rounded-lg border border-[#e5e2db] bg-white px-3 py-1.5 text-sm text-[#18181b] focus:border-[#18181b] focus:outline-none"
          >
            <option value="default">默认排序</option>
            <option value="best_asc">综合最低价 ↑</option>
            <option value="physical_asc">实体卡带现价 ↑</option>
            <option value="digital_asc">数字版现价 ↑</option>
          </select>
        </div>
      </section>

      {/* 游戏比价卡片网格 */}
      {filteredSummaries.length === 0 ? (
        <div className="surface-card mt-6 rounded-2xl px-6 py-16 text-center">
          <p className="text-base font-semibold text-[#18181b]">
            没有找到匹配的监控游戏
          </p>
          <p className="mt-1 text-sm text-[#78716c]">
            请调整搜索条件，或前往管理后台添加新的 Switch 游戏。
          </p>
        </div>
      ) : (
        <section className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
          {filteredSummaries.map((game) => {
            const phys = game.current_physical_price_cny;
            const digi = game.current_digital_price_cny;
            const diff =
              phys !== null && digi !== null
                ? Math.round((digi - phys) * 100) / 100
                : null;
            const anyAtLow = game.is_physical_at_low || game.is_digital_at_low;

            return (
              <article
                key={game.game_id}
                className="surface-card-interactive flex flex-col overflow-hidden rounded-2xl"
              >
                <div className="flex flex-1 gap-4 p-4 sm:p-5">
                  {/* 左侧卡带封面 */}
                  <Link
                    href={`/games/${game.game_id}`}
                    className="relative h-36 w-24 shrink-0 overflow-hidden rounded-xl border border-[#e5e2db] bg-[#18181b] sm:h-40 sm:w-28"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={game.cover_url || "/covers/default-switch.svg"}
                      alt={game.title_zh}
                      className="h-full w-full object-cover"
                    />
                  </Link>

                  {/* 右侧标题 + 双渠道比价块 */}
                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <Link
                          href={`/games/${game.game_id}`}
                          className="group min-w-0"
                        >
                          <h2 className="truncate text-lg font-bold tracking-tight text-[#18181b] transition-colors group-hover:text-[#e60012]">
                            {game.title_zh}
                          </h2>
                          <p className="truncate text-xs text-[#78716c]">
                            {game.title_en}
                          </p>
                        </Link>

                        {anyAtLow && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e60012] px-2.5 py-0.5 text-[11px] font-bold text-white">
                            <Flame className="h-3 w-3" />
                            触及史低
                          </span>
                        )}
                      </div>

                      {/* 双渠道对比核心数据 */}
                      <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {/* 拼多多百亿补贴实体卡带 */}
                        <div className="rounded-xl border border-[#ebe8e1] bg-[#faf9f6] p-3">
                          <div className="flex items-center justify-between gap-1">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#57534e]">
                              <Disc3 className="h-3.5 w-3.5 text-[#e60012]" />
                              拼多多全新实体
                            </span>
                            {game.is_physical_at_low && (
                              <span className="rounded bg-[#fef2f2] px-1.5 py-0.5 text-[10px] font-bold text-[#c4000f]">
                                实体史低
                              </span>
                            )}
                          </div>

                          <div className="tabular-price mt-1.5 flex items-baseline gap-2">
                            <span className="text-2xl font-extrabold text-[#18181b]">
                              {formatCny(phys)}
                            </span>
                            <span className="text-xs text-[#78716c]">
                              史低 {formatCny(game.hist_physical_low_cny)}
                            </span>
                          </div>

                          <div className="mt-1 flex items-center gap-1 truncate text-[11px] text-[#78716c]">
                            <Store className="h-3 w-3 shrink-0" />
                            <span className="truncate">
                              {game.current_physical_shop || "暂无实体采集"}
                            </span>
                          </div>
                        </div>

                        {/* Nintendo eShop 数字版 */}
                        <div className="rounded-xl border border-[#e2eff2] bg-[#f4fafb] p-3">
                          <div className="flex items-center justify-between gap-1">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#155e75]">
                              <Globe className="h-3.5 w-3.5 text-[#0e7490]" />
                              eShop 数字版
                            </span>
                            {game.is_digital_at_low ? (
                              <span className="rounded bg-[#ecfeff] px-1.5 py-0.5 text-[10px] font-bold text-[#0e7490]">
                                数字史低
                              </span>
                            ) : (
                              game.current_digital_region && (
                                <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0e7490]">
                                  {getRegionLabel(game.current_digital_region)}
                                </span>
                              )
                            )}
                          </div>

                          <div className="tabular-price mt-1.5 flex items-baseline gap-2">
                            <span className="text-2xl font-extrabold text-[#0e7490]">
                              {formatCny(digi)}
                            </span>
                            <span className="text-xs text-[#57534e]">
                              史低 {formatCny(game.hist_digital_low_cny)}
                              {game.hist_digital_low_region
                                ? ` · ${game.hist_digital_low_region}`
                                : ""}
                            </span>
                          </div>

                          <div className="mt-1 truncate font-mono text-[11px] text-[#57534e]">
                            {game.current_digital_region
                              ? `${getRegionLabel(game.current_digital_region)} · ${formatOriginalPrice(
                                  game.current_digital_original_price,
                                  game.current_digital_currency
                                )}`
                              : "尚未同步数字版"}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 底部差价结论与详情入口 */}
                <div className="flex items-center justify-between border-t border-[#efede7] bg-[#faf9f6] px-4 py-2.5 text-xs sm:px-5">
                  <div className="flex flex-wrap items-center gap-2 text-[#57534e]">
                    {diff !== null && Math.abs(diff) >= 0.01 ? (
                      diff > 0 ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#15803d]">
                          <Sparkles className="h-3.5 w-3.5" />
                          实体比数字省 ¥{diff.toFixed(0)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#0e7490]">
                          <Sparkles className="h-3.5 w-3.5" />
                          数字比实体省 ¥{Math.abs(diff).toFixed(0)}
                        </span>
                      )
                    ) : (
                      <span>合理价阈值 ≥ {formatCny(game.min_valid_price_cny)}</span>
                    )}
                    <span className="hidden text-[#a8a29e] sm:inline">·</span>
                    <span className="hidden text-[#78716c] sm:inline">
                      更新于 {formatDateTime(game.last_updated_at)}
                    </span>
                  </div>

                  <Link
                    href={`/games/${game.game_id}`}
                    id={`game-detail-link-${game.game_id}`}
                    className="inline-flex items-center gap-1 font-semibold text-[#18181b] transition-colors hover:text-[#e60012]"
                  >
                    走势与记录
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}

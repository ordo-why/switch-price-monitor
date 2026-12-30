"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Gamepad2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldBan,
  Trash2,
  X,
} from "lucide-react";
import { formatCny, formatFullDateTime } from "@/lib/format";
import type { StorageMode } from "@/lib/db/types";
import type {
  AlertLogWithGame,
  BlacklistRule,
  BlacklistRuleType,
  DigitalSyncResult,
  Game,
} from "@/lib/types";

interface AdminConsoleProps {
  storageMode: StorageMode;
  initialGames: Game[];
  initialBlacklist: BlacklistRule[];
  initialAlerts: AlertLogWithGame[];
  mailInfo: {
    configuredProvider: "resend" | "smtp";
    effectiveChannel: "resend" | "smtp" | "mock";
    recipientConfigured: boolean;
  };
  eshopRegions: string[];
  eshopMockDefault: boolean;
}

type AdminTab = "games" | "blacklist" | "alerts";

interface GameFormState {
  title_zh: string;
  title_en: string;
  eshop_nsuid: string;
  pdd_keyword: string;
  cover_url: string;
  min_valid_price_cny: string;
  is_active: boolean;
}

const EMPTY_GAME_FORM: GameFormState = {
  title_zh: "",
  title_en: "",
  eshop_nsuid: "",
  pdd_keyword: "",
  cover_url: "",
  min_valid_price_cny: "180",
  is_active: true,
};

export function AdminConsole({
  storageMode,
  initialGames,
  initialBlacklist,
  initialAlerts,
  mailInfo,
  eshopRegions,
  eshopMockDefault,
}: AdminConsoleProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>("games");

  // 数据状态
  const [games, setGames] = useState<Game[]>(initialGames);
  const [rules, setRules] = useState<BlacklistRule[]>(initialBlacklist);
  const [alerts, setAlerts] = useState<AlertLogWithGame[]>(initialAlerts);

  // 全局反馈提示
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // 数字版手动同步状态
  const [syncing, setSyncing] = useState(false);
  const [useMockSync, setUseMockSync] = useState(eshopMockDefault);
  const [lastSyncResult, setLastSyncResult] =
    useState<DigitalSyncResult | null>(null);

  // 游戏表单状态（新增 / 编辑共用）
  const [showGameForm, setShowGameForm] = useState(false);
  const [editingGameId, setEditingGameId] = useState<string | null>(null);
  const [gameForm, setGameForm] = useState<GameFormState>(EMPTY_GAME_FORM);
  const [savingGame, setSavingGame] = useState(false);

  // 黑名单新增表单
  const [newRuleType, setNewRuleType] =
    useState<BlacklistRuleType>("title_keyword");
  const [newKeyword, setNewKeyword] = useState("");
  const [savingRule, setSavingRule] = useState(false);

  // 刷新日志
  const [refreshingAlerts, setRefreshingAlerts] = useState(false);

  function showSuccess(text: string) {
    setBanner({ type: "success", text });
  }

  function showError(text: string) {
    setBanner({ type: "error", text });
  }

  // -------------------- 数字版手动同步 --------------------
  async function handleManualDigitalSync() {
    setSyncing(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/sync-digital", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mock: useMockSync,
          fallback_to_mock: true,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: string;
      } & Partial<DigitalSyncResult>;

      if (!res.ok || !json.ok) {
        showError(json.error || "数字版同步失败");
        return;
      }

      const result = json as DigitalSyncResult;
      setLastSyncResult(result);
      showSuccess(
        `数字版同步完成（模式：${result.mode}，汇率：${result.fx_source}）：检查 ${result.games_checked} 款游戏，入库 ${result.inserted} 条价格，触发 ${result.alerts_triggered} 次史低提醒。`
      );
      await handleRefreshAlerts();
    } catch (err) {
      showError(err instanceof Error ? err.message : "网络请求异常");
    } finally {
      setSyncing(false);
    }
  }

  // -------------------- 监控游戏 CRUD --------------------
  function openCreateGame() {
    setEditingGameId(null);
    setGameForm(EMPTY_GAME_FORM);
    setShowGameForm(true);
  }

  function openEditGame(game: Game) {
    setEditingGameId(game.id);
    setGameForm({
      title_zh: game.title_zh,
      title_en: game.title_en,
      eshop_nsuid: game.eshop_nsuid ?? "",
      pdd_keyword: game.pdd_keyword,
      cover_url: game.cover_url ?? "",
      min_valid_price_cny: String(game.min_valid_price_cny),
      is_active: game.is_active,
    });
    setShowGameForm(true);
  }

  async function handleSaveGame(e: FormEvent) {
    e.preventDefault();
    setSavingGame(true);
    setBanner(null);

    const payload = {
      title_zh: gameForm.title_zh.trim(),
      title_en: gameForm.title_en.trim(),
      eshop_nsuid: gameForm.eshop_nsuid.trim() || null,
      pdd_keyword: gameForm.pdd_keyword.trim(),
      cover_url: gameForm.cover_url.trim() || null,
      min_valid_price_cny: Number(gameForm.min_valid_price_cny),
      is_active: gameForm.is_active,
    };

    try {
      const url = editingGameId
        ? `/api/admin/games/${editingGameId}`
        : "/api/admin/games";
      const method = editingGameId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok: boolean;
        game?: Game;
        error?: string;
      };

      if (!res.ok || !json.ok || !json.game) {
        showError(json.error || "保存游戏失败");
        return;
      }

      if (editingGameId) {
        setGames((prev) =>
          prev.map((g) => (g.id === editingGameId ? json.game! : g))
        );
        showSuccess(`已更新监控游戏《${json.game.title_zh}》`);
      } else {
        setGames((prev) => [json.game!, ...prev]);
        showSuccess(`已新增监控游戏《${json.game.title_zh}》`);
      }
      setShowGameForm(false);
      setEditingGameId(null);
      setGameForm(EMPTY_GAME_FORM);
    } catch (err) {
      showError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSavingGame(false);
    }
  }

  async function handleToggleGameActive(game: Game) {
    setBanner(null);
    const res = await fetch(`/api/admin/games/${game.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !game.is_active }),
    });
    const json = (await res.json()) as {
      ok: boolean;
      game?: Game;
      error?: string;
    };
    if (!res.ok || !json.ok || !json.game) {
      showError(json.error || "更新状态失败");
      return;
    }
    setGames((prev) => prev.map((g) => (g.id === game.id ? json.game! : g)));
  }

  async function handleDeleteGame(game: Game) {
    if (
      !window.confirm(
        `确认删除《${game.title_zh}》吗？该操作将同时级联删除其历史价格与提醒日志。`
      )
    ) {
      return;
    }
    setBanner(null);
    const res = await fetch(`/api/admin/games/${game.id}`, {
      method: "DELETE",
    });
    const json = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !json.ok) {
      showError(json.error || "删除游戏失败");
      return;
    }
    setGames((prev) => prev.filter((g) => g.id !== game.id));
    showSuccess(`已删除游戏《${game.title_zh}》`);
  }

  // -------------------- 黑名单 CRUD --------------------
  async function handleAddRule(e: FormEvent) {
    e.preventDefault();
    if (!newKeyword.trim()) return;
    setSavingRule(true);
    setBanner(null);

    try {
      const res = await fetch("/api/admin/blacklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rule_type: newRuleType,
          keyword: newKeyword.trim(),
          is_active: true,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        rule?: BlacklistRule;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.rule) {
        showError(json.error || "添加黑名单失败");
        return;
      }
      setRules((prev) => [json.rule!, ...prev]);
      setNewKeyword("");
      showSuccess(`已添加黑名单关键词「${json.rule.keyword}」`);
    } finally {
      setSavingRule(false);
    }
  }

  async function handleToggleRule(rule: BlacklistRule) {
    const res = await fetch(`/api/admin/blacklist/${rule.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !rule.is_active }),
    });
    const json = (await res.json()) as {
      ok: boolean;
      rule?: BlacklistRule;
      error?: string;
    };
    if (!res.ok || !json.ok || !json.rule) {
      showError(json.error || "切换规则状态失败");
      return;
    }
    setRules((prev) => prev.map((r) => (r.id === rule.id ? json.rule! : r)));
  }

  async function handleDeleteRule(rule: BlacklistRule) {
    const res = await fetch(`/api/admin/blacklist/${rule.id}`, {
      method: "DELETE",
    });
    const json = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !json.ok) {
      showError(json.error || "删除规则失败");
      return;
    }
    setRules((prev) => prev.filter((r) => r.id !== rule.id));
  }

  // -------------------- 刷新邮件日志 --------------------
  async function handleRefreshAlerts() {
    setRefreshingAlerts(true);
    try {
      const res = await fetch("/api/admin/alerts");
      const json = (await res.json()) as {
        ok: boolean;
        logs?: AlertLogWithGame[];
      };
      if (res.ok && json.ok && json.logs) {
        setAlerts(json.logs);
      }
    } finally {
      setRefreshingAlerts(false);
    }
  }

  const titleRules = rules.filter((r) => r.rule_type === "title_keyword");
  const shopRules = rules.filter((r) => r.rule_type === "shop_keyword");

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* 顶部控制栏：标题 + 邮件驱动状态 + 手动同步数字版 */}
      <section className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#18181b]">
              管理后台与数据清洗配置
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#57534e]">
              <span className="rounded-md bg-[#f1efe9] px-2.5 py-1">
                数据存储：
                <strong className="font-mono text-[#18181b]">
                  {storageMode === "local"
                    ? "local (data/switch-monitor.json)"
                    : "supabase (PostgreSQL)"}
                </strong>
              </span>
              <span className="rounded-md bg-[#f1efe9] px-2.5 py-1">
                邮件通道：
                <strong className="font-mono text-[#18181b]">
                  {mailInfo.effectiveChannel === "mock"
                    ? `${mailInfo.configuredProvider} -> Mock 降级模式`
                    : mailInfo.effectiveChannel.toUpperCase()}
                </strong>
              </span>
              <span className="rounded-md bg-[#f1efe9] px-2.5 py-1 font-mono">
                eShop 区服：{eshopRegions.join(", ")}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#e5e2db] bg-[#faf9f6] px-3 py-2 text-xs font-medium text-[#44403c]">
              <input
                id="sync-mock-checkbox"
                type="checkbox"
                checked={useMockSync}
                onChange={(e) => setUseMockSync(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#e60012]"
              />
              强制 Mock 数据源
            </label>

            <button
              type="button"
              id="manual-sync-digital-btn"
              onClick={handleManualDigitalSync}
              disabled={syncing}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#0e7490] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#155e75] disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "正在同步多区服价格..." : "手动同步一次 eShop 数字版"}
            </button>
          </div>
        </div>

        {/* 同步或操作结果横幅 */}
        {banner && (
          <div
            role="status"
            className={`mt-4 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              banner.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-[#fecaca] bg-[#fef2f2] text-[#991b1b]"
            }`}
          >
            <div className="flex items-start gap-2">
              {banner.type === "success" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#dc2626]" />
              )}
              <div>
                <p className="font-medium">{banner.text}</p>
                {lastSyncResult &&
                  lastSyncResult.errors.length > 0 &&
                  banner.type === "success" && (
                    <p className="mt-1 text-xs opacity-80">
                      部分区服回退说明：{lastSyncResult.errors.slice(0, 2).join("；")}
                    </p>
                  )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="关闭提示"
              className="cursor-pointer opacity-70 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </section>

      {/* 标签页切换 */}
      <div className="flex flex-wrap gap-2 border-b border-[#e5e2db] pb-3">
        {(
          [
            {
              id: "games",
              label: `监控游戏管理 (${games.length})`,
              icon: Gamepad2,
            },
            {
              id: "blacklist",
              label: `黑名单词库 (${rules.length})`,
              icon: ShieldBan,
            },
            {
              id: "alerts",
              label: `邮件发送日志 (${alerts.length})`,
              icon: Bell,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              id={`admin-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                active
                  ? "bg-[#18181b] text-white"
                  : "border border-[#e5e2db] bg-white text-[#57534e] hover:bg-[#f1efe9]"
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ================= TAB 1: 监控游戏管理 ================= */}
      {activeTab === "games" && (
        <section className="space-y-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-[#57534e]">
              配置拼多多搜索关键词、eShop NSUID 与防配件低价阈值（低于阈值将被过滤引擎直接丢弃）。
            </p>
            <button
              type="button"
              id="add-game-btn"
              onClick={openCreateGame}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#e60012] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#c4000f]"
            >
              <Plus className="h-4 w-4" />
              新增监控游戏
            </button>
          </div>

          {showGameForm && (
            <form
              onSubmit={handleSaveGame}
              className="surface-card rounded-2xl p-5 sm:p-6"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#18181b]">
                  {editingGameId ? "编辑监控游戏" : "新增监控游戏"}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowGameForm(false)}
                  className="cursor-pointer text-[#78716c] hover:text-[#18181b]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-[#44403c]">
                    游戏中文名 *
                  </label>
                  <input
                    required
                    value={gameForm.title_zh}
                    onChange={(e) =>
                      setGameForm((f) => ({ ...f, title_zh: e.target.value }))
                    }
                    placeholder="如：火焰纹章 Engage"
                    className="mt-1 w-full rounded-lg border border-[#e5e2db] px-3 py-2 text-sm focus:border-[#18181b] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#44403c]">
                    游戏英文名 *
                  </label>
                  <input
                    required
                    value={gameForm.title_en}
                    onChange={(e) =>
                      setGameForm((f) => ({ ...f, title_en: e.target.value }))
                    }
                    placeholder="如：Fire Emblem Engage"
                    className="mt-1 w-full rounded-lg border border-[#e5e2db] px-3 py-2 text-sm focus:border-[#18181b] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#44403c]">
                    eShop NSUID（14 位数字）
                  </label>
                  <input
                    value={gameForm.eshop_nsuid}
                    onChange={(e) =>
                      setGameForm((f) => ({ ...f, eshop_nsuid: e.target.value }))
                    }
                    placeholder="例如 70010000058802"
                    className="mt-1 w-full rounded-lg border border-[#e5e2db] px-3 py-2 font-mono text-sm focus:border-[#18181b] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#44403c]">
                    拼多多搜索关键词 *
                  </label>
                  <input
                    required
                    value={gameForm.pdd_keyword}
                    onChange={(e) =>
                      setGameForm((f) => ({ ...f, pdd_keyword: e.target.value }))
                    }
                    placeholder="例如 火焰纹章 engage switch 卡带"
                    className="mt-1 w-full rounded-lg border border-[#e5e2db] px-3 py-2 text-sm focus:border-[#18181b] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#44403c]">
                    最低合理价阈值（CNY）*
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={gameForm.min_valid_price_cny}
                    onChange={(e) =>
                      setGameForm((f) => ({
                        ...f,
                        min_valid_price_cny: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-[#e5e2db] px-3 py-2 font-mono text-sm focus:border-[#18181b] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#44403c]">
                    封面图 URL（可选）
                  </label>
                  <input
                    value={gameForm.cover_url}
                    onChange={(e) =>
                      setGameForm((f) => ({ ...f, cover_url: e.target.value }))
                    }
                    placeholder="/covers/default-switch.svg 或 https://..."
                    className="mt-1 w-full rounded-lg border border-[#e5e2db] px-3 py-2 text-sm focus:border-[#18181b] focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#44403c]">
                  <input
                    type="checkbox"
                    checked={gameForm.is_active}
                    onChange={(e) =>
                      setGameForm((f) => ({ ...f, is_active: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[#e60012]"
                  />
                  启用监控
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowGameForm(false)}
                    className="cursor-pointer rounded-lg border border-[#e5e2db] px-4 py-2 text-sm font-medium text-[#57534e] hover:bg-[#f6f5f2]"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={savingGame}
                    className="cursor-pointer rounded-lg bg-[#18181b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#27272a] disabled:opacity-50"
                  >
                    {savingGame ? "保存中..." : "保存配置"}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="surface-card overflow-hidden rounded-2xl">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#e5e2db] bg-[#faf9f6] text-xs font-semibold text-[#78716c]">
                    <th className="px-4 py-3">游戏名称</th>
                    <th className="px-4 py-3">拼多多搜索词</th>
                    <th className="px-4 py-3">eShop NSUID</th>
                    <th className="px-4 py-3 text-right">合理价阈值</th>
                    <th className="px-4 py-3">状态</th>
                    <th className="px-4 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efede7]">
                  {games.map((game) => (
                    <tr key={game.id} className="hover:bg-[#faf9f6]">
                      <td className="px-4 py-3">
                        <Link
                          href={`/games/${game.id}`}
                          className="font-semibold text-[#18181b] hover:text-[#e60012]"
                        >
                          {game.title_zh}
                        </Link>
                        <div className="text-xs text-[#78716c]">
                          {game.title_en}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#44403c]">
                        {game.pdd_keyword}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#57534e]">
                        {game.eshop_nsuid || "--"}
                      </td>
                      <td className="tabular-price px-4 py-3 text-right font-mono text-xs font-semibold text-[#18181b]">
                        ≥ {formatCny(game.min_valid_price_cny)}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleToggleGameActive(game)}
                          className={`cursor-pointer rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            game.is_active
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-[#f1efe9] text-[#78716c]"
                          }`}
                        >
                          {game.is_active ? "监控中" : "已暂停"}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditGame(game)}
                            className="cursor-pointer rounded-lg border border-[#e5e2db] p-1.5 text-[#57534e] hover:bg-white hover:text-[#18181b]"
                            title="编辑"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteGame(game)}
                            className="cursor-pointer rounded-lg border border-[#e5e2db] p-1.5 text-[#78716c] hover:border-[#fecaca] hover:bg-[#fef2f2] hover:text-[#dc2626]"
                            title="删除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* ================= TAB 2: 黑名单词库管理 ================= */}
      {activeTab === "blacklist" && (
        <section className="space-y-5">
          <form
            onSubmit={handleAddRule}
            className="surface-card flex flex-col gap-3 rounded-2xl p-5 sm:flex-row sm:items-end"
          >
            <div className="sm:w-48">
              <label className="block text-xs font-semibold text-[#44403c]">
                过滤维度
              </label>
              <select
                value={newRuleType}
                onChange={(e) =>
                  setNewRuleType(e.target.value as BlacklistRuleType)
                }
                className="mt-1 w-full rounded-lg border border-[#e5e2db] bg-white px-3 py-2 text-sm focus:border-[#18181b] focus:outline-none"
              >
                <option value="title_keyword">商品标题关键词</option>
                <option value="shop_keyword">店铺名关键词</option>
              </select>
            </div>

            <div className="flex-1">
              <label className="block text-xs font-semibold text-[#44403c]">
                新增黑名单关键词（大小写不敏感匹配）
              </label>
              <input
                required
                value={newKeyword}
                onChange={(e) => setNewKeyword(e.target.value)}
                placeholder="例如：二手、租、保护壳、空盒、回收店..."
                className="mt-1 w-full rounded-lg border border-[#e5e2db] px-3 py-2 text-sm focus:border-[#18181b] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingRule}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#e60012] px-4 py-2 text-sm font-semibold text-white hover:bg-[#c4000f] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {savingRule ? "添加中..." : "添加规则"}
            </button>
          </form>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {(
              [
                {
                  title: "商品标题黑名单（title_keyword）",
                  desc: "命中以下任意词的拼多多商品将被拦截，不入库且不污染史低。",
                  list: titleRules,
                },
                {
                  title: "店铺名黑名单（shop_keyword）",
                  desc: "命中以下店铺名关键词（如回收店、租赁店、配件店）的商品直接丢弃。",
                  list: shopRules,
                },
              ] as const
            ).map((group) => (
              <div
                key={group.title}
                className="surface-card rounded-2xl p-5"
              >
                <h2 className="text-base font-bold text-[#18181b]">
                  {group.title}
                  <span className="ml-2 text-xs font-normal text-[#78716c]">
                    ({group.list.length})
                  </span>
                </h2>
                <p className="mt-0.5 text-xs text-[#78716c]">{group.desc}</p>

                <div className="mt-4 flex flex-wrap gap-2">
                  {group.list.length === 0 ? (
                    <span className="text-xs text-[#a8a29e]">暂无规则</span>
                  ) : (
                    group.list.map((rule) => (
                      <div
                        key={rule.id}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                          rule.is_active
                            ? "border-[#e5e2db] bg-[#faf9f6] text-[#18181b]"
                            : "border-dashed border-[#d4d0c7] bg-white text-[#a8a29e] line-through"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleRule(rule)}
                          className="cursor-pointer hover:text-[#e60012]"
                          title={rule.is_active ? "点击暂停该规则" : "点击启用该规则"}
                        >
                          {rule.keyword}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRule(rule)}
                          className="cursor-pointer text-[#a8a29e] hover:text-[#dc2626]"
                          title="删除规则"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ================= TAB 3: 邮件发送日志 ================= */}
      {activeTab === "alerts" && (
        <section className="surface-card rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#18181b]">
                史低提醒邮件发送日志
              </h2>
              <p className="mt-0.5 text-xs text-[#78716c]">
                同一游戏同类型 24 小时冷却期内不重复发送，除非刷新更低价。
              </p>
            </div>
            <button
              type="button"
              onClick={handleRefreshAlerts}
              disabled={refreshingAlerts}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#e5e2db] bg-white px-3 py-1.5 text-xs font-semibold text-[#18181b] hover:bg-[#f6f5f2]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshingAlerts ? "animate-spin" : ""}`}
              />
              刷新日志
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e5e2db] text-[#78716c]">
                  <th className="py-2.5 pr-4">触发时间</th>
                  <th className="py-2.5 pr-4">游戏</th>
                  <th className="py-2.5 pr-4">渠道</th>
                  <th className="py-2.5 pr-4 text-right">原史低</th>
                  <th className="py-2.5 pr-4 text-right">新史低</th>
                  <th className="py-2.5 pr-4">邮件通道</th>
                  <th className="py-2.5 text-right">投递状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efede7]">
                {alerts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-10 text-center text-sm text-[#78716c]"
                    >
                      暂无提醒日志
                    </td>
                  </tr>
                ) : (
                  alerts.map((log) => (
                    <tr key={log.id} className="hover:bg-[#faf9f6]">
                      <td className="whitespace-nowrap py-3 pr-4 font-mono text-[#57534e]">
                        {formatFullDateTime(log.sent_at)}
                      </td>
                      <td className="py-3 pr-4 font-semibold text-[#18181b]">
                        <Link
                          href={`/games/${log.game_id}`}
                          className="hover:text-[#e60012]"
                        >
                          {log.games?.title_zh ?? log.game_id}
                        </Link>
                      </td>
                      <td className="py-3 pr-4">
                        {log.format === "physical" ? (
                          <span className="rounded bg-[#fef2f2] px-2 py-0.5 font-semibold text-[#c4000f]">
                            实体卡带
                          </span>
                        ) : (
                          <span className="rounded bg-[#ecfeff] px-2 py-0.5 font-semibold text-[#0e7490]">
                            数字版
                          </span>
                        )}
                      </td>
                      <td className="tabular-price py-3 pr-4 text-right font-mono text-[#78716c]">
                        {formatCny(log.previous_low_cny)}
                      </td>
                      <td className="tabular-price py-3 pr-4 text-right font-mono font-bold text-[#e60012]">
                        {formatCny(log.new_low_cny)}
                      </td>
                      <td className="py-3 pr-4 font-mono text-[#57534e]">
                        {log.channel}
                      </td>
                      <td className="py-3 text-right">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 font-semibold ${
                            log.status === "sent"
                              ? "bg-emerald-50 text-emerald-700"
                              : log.status === "mocked"
                                ? "bg-amber-50 text-amber-800"
                                : log.status === "skipped_cooldown"
                                  ? "bg-[#f1efe9] text-[#57534e]"
                                  : "bg-[#fef2f2] text-[#dc2626]"
                          }`}
                        >
                          {log.status === "sent"
                            ? "已发送"
                            : log.status === "mocked"
                              ? "Mock 打印"
                              : log.status === "skipped_cooldown"
                                ? "冷却跳过"
                                : "发送失败"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

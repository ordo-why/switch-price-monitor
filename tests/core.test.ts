import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { evaluateAlertDecision } from "../lib/alerts";
import { LocalJsonRepository } from "../lib/db/local";
import { DuplicateResourceError } from "../lib/db/types";
import {
  DEFAULT_SHOP_BLACKLIST_KEYWORDS,
  DEFAULT_TITLE_BLACKLIST_KEYWORDS,
  evaluatePhysicalItem,
} from "../lib/filter";
import { convertToCny } from "../lib/fx";
import { processPhysicalIngest } from "../lib/ingest/physical";
import {
  createLocalSessionToken,
  verifyLocalAdminCredentials,
  verifyLocalSessionToken,
} from "../lib/local-auth";
import type { BlacklistRule, Game } from "../lib/types";

const SAMPLE_GAME: Pick<Game, "title_zh" | "min_valid_price_cny" | "is_active"> = {
  title_zh: "塞尔达传说：王国之泪",
  min_valid_price_cny: 220,
  is_active: true,
};

const SAMPLE_RULES: Pick<BlacklistRule, "rule_type" | "keyword" | "is_active">[] = [
  ...DEFAULT_TITLE_BLACKLIST_KEYWORDS.map((keyword) => ({
    rule_type: "title_keyword" as const,
    keyword,
    is_active: true,
  })),
  ...DEFAULT_SHOP_BLACKLIST_KEYWORDS.map((keyword) => ({
    rule_type: "shop_keyword" as const,
    keyword,
    is_active: true,
  })),
];

describe("数据清洗与防误报引擎 (lib/filter.ts)", () => {
  it("应放行正常的全新拼多多百亿补贴实体卡带", () => {
    const res = evaluatePhysicalItem(
      {
        item_title: "任天堂Switch 塞尔达传说王国之泪 全新港版中文实体卡带",
        shop_name: "百亿补贴电玩官方直营",
        price_cny: 268,
        condition: "new",
      },
      SAMPLE_GAME,
      SAMPLE_RULES
    );
    assert.equal(res.passed, true);
  });

  it("应拦截标题命中二手/租赁/空盒/配件黑名单的商品", () => {
    const cases = [
      "Switch 王国之泪 个人自用二手回血",
      "塞尔达传说王国之泪 仅盒 空盒 无卡",
      "塞尔达 王国之泪 透明保护壳 贴纸套装",
      "Switch 王国之泪 卡带出租 租借",
    ];
    for (const item_title of cases) {
      const res = evaluatePhysicalItem(
        {
          item_title,
          shop_name: "普通电玩店",
          price_cny: 250,
          condition: "new",
        },
        SAMPLE_GAME,
        SAMPLE_RULES
      );
      assert.equal(res.passed, false);
      assert.equal(res.code, "TITLE_BLACKLIST");
    }
  });

  it("应拦截店铺名命中黑名单的商家", () => {
    const res = evaluatePhysicalItem(
      {
        item_title: "任天堂Switch 塞尔达传说王国之泪 全新港版中文",
        shop_name: "老王电玩二手回收铺",
        price_cny: 260,
        condition: "new",
      },
      SAMPLE_GAME,
      SAMPLE_RULES
    );
    assert.equal(res.passed, false);
    assert.equal(res.code, "SHOP_BLACKLIST");
  });

  it("应拦截低于游戏最低合理价阈值的异常低价商品", () => {
    const res = evaluatePhysicalItem(
      {
        item_title: "任天堂Switch 塞尔达传说王国之泪 限时特惠",
        shop_name: "百亿补贴直营",
        price_cny: 128,
        condition: "new",
      },
      SAMPLE_GAME,
      SAMPLE_RULES
    );
    assert.equal(res.passed, false);
    assert.equal(res.code, "BELOW_MIN_VALID_PRICE");
  });

  it("应拦截非全新成色（condition=used）的商品", () => {
    const res = evaluatePhysicalItem(
      {
        item_title: "塞尔达传说王国之泪 港版中文实体卡带",
        shop_name: "百亿补贴直营",
        price_cny: 245,
        condition: "used",
      },
      SAMPLE_GAME,
      SAMPLE_RULES
    );
    assert.equal(res.passed, false);
    assert.equal(res.code, "USED_CONDITION");
  });
});

describe("史低判定与 24 小时冷却机制 (lib/alerts.ts)", () => {
  const now = new Date("2026-12-30T10:00:00.000Z");

  it("首次入库无历史基准价时不触发提醒", () => {
    const decision = evaluateAlertDecision({
      previousLowCny: null,
      newPriceCny: 268,
      recentAlert: null,
      cooldownHours: 24,
      now,
    });
    assert.equal(decision.shouldAlert, false);
  });

  it("价格持平或高于历史最低价时不触发提醒", () => {
    const equalDecision = evaluateAlertDecision({
      previousLowCny: 268,
      newPriceCny: 268,
      recentAlert: null,
      cooldownHours: 24,
      now,
    });
    assert.equal(equalDecision.shouldAlert, false);
  });

  it("价格严格低于历史最低价且无冷却记录时触发提醒", () => {
    const decision = evaluateAlertDecision({
      previousLowCny: 268,
      newPriceCny: 255,
      recentAlert: null,
      cooldownHours: 24,
      now,
    });
    assert.equal(decision.shouldAlert, true);
  });

  it("24 小时冷却期内未低于上次提醒价时跳过重复发送", () => {
    const decision = evaluateAlertDecision({
      previousLowCny: 268,
      newPriceCny: 255,
      recentAlert: {
        new_low_cny: 255,
        sent_at: "2026-12-30T05:00:00.000Z",
        status: "sent",
      },
      cooldownHours: 24,
      now,
    });
    assert.equal(decision.shouldAlert, false);
    assert.equal(decision.isCooldownSkipped, true);
  });

  it("24 小时冷却期内刷新更低价时打破冷却立即发送", () => {
    const decision = evaluateAlertDecision({
      previousLowCny: 255,
      newPriceCny: 245,
      recentAlert: {
        new_low_cny: 255,
        sent_at: "2026-12-30T05:00:00.000Z",
        status: "mocked",
      },
      cooldownHours: 24,
      now,
    });
    assert.equal(decision.shouldAlert, true);
  });
});

describe("本地 JSON 持久化仓库与完整入库流 (lib/db/local.ts)", () => {
  it("首次访问应自动初始化 5 款游戏种子、黑名单、历史价格并计算聚合视图", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "spm-test-"));
    const dataFile = path.join(tmpDir, "switch-monitor.json");

    try {
      const repo = new LocalJsonRepository(dataFile);
      const summaries = await repo.listGamePriceSummaries();
      assert.equal(summaries.length, 5);

      const zelda = summaries.find((g) => g.title_zh.includes("王国之泪"));
      assert.ok(zelda);
      assert.equal(zelda.current_physical_price_cny, 278);
      assert.equal(zelda.is_physical_at_low, true);
      assert.equal(zelda.current_digital_region, "JP");

      // 验证重复黑名单关键词抛出 DuplicateResourceError
      await assert.rejects(
        () =>
          repo.createBlacklistRule({
            rule_type: "title_keyword",
            keyword: "二手",
          }),
        DuplicateResourceError
      );

      // 验证完整实体上报管道：脏数据拦截 + 新史低触发 Mock 邮件并写入 alert_logs
      const ingestRes = await processPhysicalIngest(repo, [
        {
          game_title: "宝可梦 朱",
          item_title: "宝可梦 朱 闲置二手 99新",
          shop_name: "百亿补贴店",
          price_cny: 188,
        },
        {
          game_title: "宝可梦 朱",
          item_title: "任天堂Switch 宝可梦 朱 全新未拆封中文卡带",
          shop_name: "任天堂百亿补贴直营",
          price_cny: 199,
        },
      ]);
      assert.equal(ingestRes.received, 2);
      assert.equal(ingestRes.filtered, 1);
      assert.equal(ingestRes.inserted, 1);
      assert.equal(ingestRes.alerts_triggered, 1);

      // 验证聚合视图已更新为最新史低 ¥199
      const pokemonSummary = await repo.getGamePriceSummary(
        "11111111-1111-4111-8111-000000000004"
      );
      assert.equal(pokemonSummary?.current_physical_price_cny, 199);
      assert.equal(pokemonSummary?.hist_physical_low_cny, 199);
      assert.equal(pokemonSummary?.is_physical_at_low, true);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("本地零配置账号与签名 Cookie 认证 (lib/local-auth.ts)", () => {
  it("应正确校验默认本地账号密码并验证/拒绝伪造 Token", () => {
    assert.equal(verifyLocalAdminCredentials("admin", "switch123456"), true);
    assert.equal(verifyLocalAdminCredentials("admin", "wrong-password"), false);

    const token = createLocalSessionToken("admin", 3600);
    const verified = verifyLocalSessionToken(token);
    assert.deepEqual(verified, { username: "admin" });

    assert.equal(verifyLocalSessionToken(`${token}tampered`), null);
  });
});

describe("汇率换算模块 (lib/fx.ts)", () => {
  it("应正确将外币金额折算为保留两位小数的 CNY", () => {
    const cny = convertToCny(6500, "JPY", {
      cnyPerUnit: { CNY: 1, JPY: 0.048 },
      source: "fallback",
      fetchedAt: Date.now(),
    });
    assert.equal(cny, 312);
  });
});

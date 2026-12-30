#!/usr/bin/env node
/**
 * ============================================================================
 * 本地模拟上报端到端测试脚本（跨平台兼容 Windows PowerShell / CMD / macOS / Linux）
 * 文件路径：scripts/test-ingest.mjs
 * ============================================================================
 *
 * 使用方式：
 *   1. 直接执行 npm run dev 启动本地服务（默认 STORAGE_MODE=local 零配置即可跑通）
 *   2. 在另一个终端窗口执行：
 *        npm run test:ingest
 *      或同时测试数字版同步：
 *        node scripts/test-ingest.mjs --with-digital
 *
 * 可选参数：
 *   --url=http://localhost:3000    指定目标服务地址（默认读取 NEXT_PUBLIC_APP_URL）
 *   --with-digital                 额外测试 POST /api/cron/sync-digital（使用 Mock 数据源）
 *
 * 自动验证三大核心场景：
 *   场景 1：正常全新实体卡带入库（高于当前史低 -> 正常入库，不触发邮件）
 *   场景 2：二手 / 配件 / 店铺黑名单 / 低于合理价阈值被清洗引擎拦截（打印详细拦截原因）
 *   场景 3：全新实体卡带刷新历史最低价 -> 触发史低邮件提醒（未配邮件密钥时在服务端控制台 Mock 打印）
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

// -------------------- 1. 兼容 Windows CRLF 的 .env.local 加载器 --------------------
function loadEnvFile(filename) {
  const fullPath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return;

  const content = fs.readFileSync(fullPath, "utf8");
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

// -------------------- 2. 读取命令行与环境参数 --------------------
const args = process.argv.slice(2);
const urlArg = args.find((a) => a.startsWith("--url="))?.slice("--url=".length);
const withDigital = args.includes("--with-digital");

const BASE_URL = (
  urlArg ||
  process.env.NEXT_PUBLIC_APP_URL ||
  "http://localhost:3000"
).replace(/\/+$/, "");

// 种子预置的《宝可梦 朱》（初始历史最低 ¥215，最低合理价阈值 ¥170）
const TARGET_GAME_ID = "11111111-1111-4111-8111-000000000004";
const TARGET_GAME_TITLE = "宝可梦 朱";

function assert(condition, message) {
  if (!condition) {
    throw new Error(`断言失败：${message}`);
  }
}

async function postIngest(apiKey, payload) {
  const res = await fetch(`${BASE_URL}/api/ingest/physical`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`接口返回非 JSON（HTTP ${res.status}）：${text.slice(0, 300)}`);
  }

  if (!res.ok || !json.ok) {
    throw new Error(
      `请求失败 HTTP ${res.status}: ${json.error || JSON.stringify(json)}`
    );
  }

  return json;
}

async function main() {
  console.log("==============================================================");
  console.log("Switch 实体卡带上报接口端到端测试 (scripts/test-ingest.mjs)");
  console.log(`目标服务：${BASE_URL}`);
  console.log("==============================================================\n");

  // 0. 健康检查并自动探测服务端当前存储模式（local / supabase）
  let health;
  try {
    const healthRes = await fetch(`${BASE_URL}/api/health`);
    health = await healthRes.json();
    console.log("[0/3] 服务健康检查通过：", {
      storage_mode: health.storage_mode,
      storage_ready: health.storage_ready,
      public_read_enabled: health.public_read_enabled,
      mail_channel: health.mail?.effectiveChannel,
    });
    if (!health.admin_storage_ready) {
      console.error(
        "[ERROR] 当前处于 Supabase 模式但未配置 SUPABASE_SERVICE_ROLE_KEY，请完善 .env.local 或改回 STORAGE_MODE=local。"
      );
      process.exit(1);
    }
  } catch (err) {
    console.error(
      `[ERROR] 无法连接到 ${BASE_URL}，请先运行 npm run dev 启动本地服务。\n原因：${err.message}`
    );
    process.exit(1);
  }

  const isLocal = health.storage_mode === "local";
  const INGEST_API_KEY =
    process.env.INGEST_API_KEY?.trim() ||
    (isLocal ? "dev-local-ingest-key" : "");
  const CRON_SECRET =
    process.env.CRON_SECRET?.trim() || (isLocal ? "dev-local-cron-secret" : "");

  if (!INGEST_API_KEY) {
    console.error(
      "[ERROR] 云端模式下未找到 INGEST_API_KEY，请在 .env.local 中配置后再运行。"
    );
    process.exit(1);
  }

  // ------------------------------------------------------------------
  // 场景 1：正常全新实体卡带入库（高于当前史低 ¥215，不触发史低提醒）
  // ------------------------------------------------------------------
  console.log(
    "\n[1/3] 测试场景 1：正常全新卡带入库（非史低，预期 inserted=1, alerts_triggered=0）"
  );
  const scenario1 = await postIngest(INGEST_API_KEY, {
    game_id: TARGET_GAME_ID,
    item_title: "任天堂Switch 宝可梦 朱 全新塑封港版中文 实体卡带",
    shop_name: "百亿补贴电玩官方直营",
    price_cny: 232.0,
    condition: "new",
    platform: "pdd_subsidy",
    product_url:
      "https://mobile.yangkeduo.com/goods.html?goods_id=test_normal_01",
  });
  console.log("返回结果：", JSON.stringify(scenario1, null, 2));
  assert(scenario1.received === 1, "场景 1 received 应为 1");
  assert(scenario1.inserted === 1, "场景 1 inserted 应为 1");
  assert(scenario1.filtered === 0, "场景 1 filtered 应为 0");
  assert(scenario1.alerts_triggered === 0, "场景 1 非史低不应触发提醒");
  console.log("✓ 场景 1 验证通过！");

  // ------------------------------------------------------------------
  // 场景 2：二手 / 空盒配件 / 二手店铺 / 低于合理价阈值，全部被拦截
  // ------------------------------------------------------------------
  console.log(
    "\n[2/3] 测试场景 2：二手/配件/黑名单店铺/低价阈值拦截（预期 received=4, filtered=4, inserted=0）"
  );
  const scenario2 = await postIngest(INGEST_API_KEY, [
    {
      game_id: TARGET_GAME_ID,
      item_title: "Switch 宝可梦 朱 个人自用二手回血 99新实体卡带",
      shop_name: "电玩优选百亿补贴店",
      price_cny: 185.0,
      condition: "new",
    },
    {
      game_id: TARGET_GAME_ID,
      item_title: "Switch 宝可梦 朱 限量透明保护壳 赠卡盒收纳盒",
      shop_name: "主机周边专营店",
      price_cny: 29.9,
      condition: "new",
    },
    {
      game_id: TARGET_GAME_ID,
      item_title: "任天堂Switch 宝可梦 朱 全新港版中文实体卡带",
      shop_name: "老王电玩二手回收店",
      price_cny: 199.0,
      condition: "new",
    },
    {
      game_id: TARGET_GAME_ID,
      item_title: "任天堂Switch 宝可梦 朱 补贴专享活动款",
      shop_name: "百亿补贴电玩官方直营",
      price_cny: 88.0, // 低于《宝可梦 朱》min_valid_price_cny = 170
      condition: "new",
    },
  ]);
  console.log("返回结果：", JSON.stringify(scenario2, null, 2));
  assert(scenario2.received === 4, "场景 2 received 应为 4");
  assert(scenario2.filtered === 4, "场景 2 filtered 应为 4");
  assert(scenario2.inserted === 0, "场景 2 inserted 应为 0");
  console.log("✓ 场景 2 验证通过！（所有脏数据均已精准拦截）");

  // ------------------------------------------------------------------
  // 场景 3：全新卡带刷新史低价，触发邮件提醒（Mock 或真实通道）
  // ------------------------------------------------------------------
  const newLowPrice = Number((171 + Math.random() * 18).toFixed(2));
  console.log(
    `\n[3/3] 测试场景 3：《${TARGET_GAME_TITLE}》全新卡带刷新史低价 ¥${newLowPrice}（预期 inserted=1 且触发提醒）`
  );
  const scenario3 = await postIngest(INGEST_API_KEY, {
    game_title: TARGET_GAME_TITLE,
    item_title: "任天堂Switch 宝可梦 朱 全新未拆封中文 实体卡带 百亿补贴夜场价",
    shop_name: "任天堂百亿补贴直营",
    price_cny: newLowPrice,
    condition: "new",
    platform: "pdd_subsidy",
    product_url: "https://mobile.yangkeduo.com/goods.html?goods_id=test_atl_03",
  });
  console.log("返回结果：", JSON.stringify(scenario3, null, 2));
  assert(scenario3.inserted === 1, "场景 3 inserted 应为 1");
  assert(scenario3.filtered === 0, "场景 3 filtered 应为 0");

  if (scenario3.alerts_triggered >= 1) {
    console.log(
      "✓ 场景 3 验证通过！已触发史低提醒（未配邮件密钥时可在服务终端查看 [MAIL MOCK MODE] 日志，并在 /admin 邮件日志中可见）。"
    );
  } else {
    console.log(
      "ℹ 场景 3 已入库，但未触发新提醒（可能你此前已测试过更低价格；删除 data/switch-monitor.json 可重置种子数据）。"
    );
  }

  // ------------------------------------------------------------------
  // 可选：测试数字版同步定时接口
  // ------------------------------------------------------------------
  if (withDigital) {
    console.log("\n[扩展测试] 调用 POST /api/cron/sync-digital（mock=true）...");
    if (!CRON_SECRET) {
      console.warn("跳过数字版同步测试：未配置 CRON_SECRET");
    } else {
      const syncRes = await fetch(`${BASE_URL}/api/cron/sync-digital`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${CRON_SECRET}`,
        },
        body: JSON.stringify({ mock: true }),
      });
      const syncJson = await syncRes.json();
      console.log("数字版同步返回：", JSON.stringify(syncJson, null, 2));
      assert(syncRes.ok && syncJson.ok, "数字版同步应返回 ok=true");
      console.log("✓ 数字版同步接口验证通过！");
    }
  }

  console.log("\n==============================================================");
  console.log("全部端到端测试流程执行完毕！");
  console.log("==============================================================");
}

main().catch((err) => {
  console.error("\n[FAILED]", err.message || err);
  process.exit(1);
});

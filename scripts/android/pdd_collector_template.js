/**
 * ============================================================================
 * 拼多多百亿补贴 Switch 实体卡带自动采集与上报脚本模板（AutoX.js v6+）
 * 文件路径：scripts/android/pdd_collector_template.js
 * ============================================================================
 *
 * 使用前准备（闲置安卓手机）：
 * 1. 安装 AutoX.js，开启「无障碍服务」与「悬浮窗权限」。
 * 2. 修改下方 CONFIG 中的 API_BASE_URL（部署后的域名或局域网 IP）与 INGEST_API_KEY。
 * 3. 打开拼多多 App，使用 AutoX.js「布局范围分析」工具核对下方标注为
 *    【控件占位点】的选择器（拼多多不同版本 UI 控件 ID/文案可能微调）。
 * 4. 在 AutoX.js 中为本脚本配置定时任务（如每 2~4 小时执行一次），并保持熄屏不断网。
 */

"auto";

// ============================= 1. 基础配置区 =============================
const CONFIG = {
  // 云端或局域网 Next.js 服务地址（末尾不要加斜杠）
  API_BASE_URL: "https://your-domain.vercel.app",
  // 与服务端 .env.local 中的 INGEST_API_KEY 保持一致
  INGEST_API_KEY: "REPLACE_WITH_YOUR_INGEST_API_KEY",

  // 拼多多 Android 包名
  PDD_PACKAGE: "com.xunmeng.pinduoduo",

  // 每款游戏最多采集前 N 条百亿补贴搜索结果（过多易触发风控，建议 5~8 条）
  MAX_ITEMS_PER_GAME: 6,

  // 拟人化操作延时区间（毫秒），降低风控风险
  STEP_DELAY_MIN_MS: 1800,
  STEP_DELAY_MAX_MS: 3600,

  // 待采集的游戏清单（game_id 对应 Supabase games.id，也可仅填 pdd_keyword 由服务端自动匹配）
  MONITORED_GAMES: [
    {
      game_id: "11111111-1111-4111-8111-000000000001",
      game_title: "塞尔达传说：王国之泪",
      pdd_keyword: "塞尔达传说 王国之泪 switch 卡带",
    },
    {
      game_id: "11111111-1111-4111-8111-000000000002",
      game_title: "超级马力欧兄弟 惊奇",
      pdd_keyword: "超级马力欧兄弟 惊奇 switch 卡带",
    },
    {
      game_id: "11111111-1111-4111-8111-000000000003",
      game_title: "集合啦！动物森友会",
      pdd_keyword: "集合啦 动物森友会 switch 卡带",
    },
    {
      game_id: "11111111-1111-4111-8111-000000000004",
      game_title: "宝可梦 朱",
      pdd_keyword: "宝可梦 朱 switch 卡带",
    },
    {
      game_id: "11111111-1111-4111-8111-000000000005",
      game_title: "异度神剑3",
      pdd_keyword: "异度神剑3 switch 卡带",
    },
  ],
};

// ============================= 2. 页面控件占位点 =============================
// 请根据你手机上拼多多 App 的实际版本，用 AutoX.js 布局分析替换以下选择器：
const SELECTORS = {
  // 【控件占位点 1】首页「百亿补贴」频道入口按钮
  SUBSIDY_ENTRY_TEXT: "百亿补贴",

  // 【控件占位点 2】百亿补贴频道顶部搜索栏（点击后唤起输入框）
  SUBSIDY_SEARCH_BAR_DESC: "搜索",
  SUBSIDY_SEARCH_INPUT_CLASS: "android.widget.EditText",

  // 【控件占位点 3】搜索确认按钮文案
  SEARCH_SUBMIT_TEXT: "搜索",

  // 【控件占位点 4】商品列表卡片容器（RecyclerView 子项）
  LIST_CONTAINER_CLASS: "androidx.recyclerview.widget.RecyclerView",

  // 【控件占位点 5】价格匹配正则（例如 ¥278 或 ¥278.5）
  PRICE_REGEX: /¥\s*(\d+(?:\.\d{1,2})?)/,
};

// ============================= 3. 工具函数 =============================
function humanSleep(minMs, maxMs) {
  const min = minMs || CONFIG.STEP_DELAY_MIN_MS;
  const max = maxMs || CONFIG.STEP_DELAY_MAX_MS;
  const ms = Math.floor(Math.random() * (max - min + 1)) + min;
  sleep(ms);
}

function safeClickNode(node) {
  if (!node) return false;
  if (node.clickable()) {
    return node.click();
  }
  const b = node.bounds();
  if (b && b.width() > 0 && b.height() > 0) {
    click(b.centerX(), b.centerY());
    return true;
  }
  return false;
}

/**
 * 打开拼多多并进入百亿补贴频道
 */
function openPddSubsidyChannel() {
  toastLog("[PDD] 启动拼多多 App...");
  app.launchPackage(CONFIG.PDD_PACKAGE);
  humanSleep(3500, 5000);

  // 【控件占位点 1】定位首页「百亿补贴」入口
  const subsidyBtn =
    text(SELECTORS.SUBSIDY_ENTRY_TEXT).findOne(6000) ||
    descContains(SELECTORS.SUBSIDY_ENTRY_TEXT).findOne(3000);

  if (!subsidyBtn) {
    throw new Error(
      "未找到「百亿补贴」入口，请检查是否弹出广告弹窗或更新 SELECTORS.SUBSIDY_ENTRY_TEXT"
    );
  }

  safeClickNode(subsidyBtn);
  humanSleep(2500, 4000);
  toastLog("[PDD] 已进入百亿补贴频道");
}

/**
 * 在百亿补贴频道内搜索指定游戏关键词并提取可见商品列表
 */
function scrapeGameInSubsidy(game) {
  toastLog("[PDD] 搜索游戏：" + game.game_title + " -> " + game.pdd_keyword);

  // 【控件占位点 2】点击百亿补贴搜索框
  const searchTrigger =
    descContains(SELECTORS.SUBSIDY_SEARCH_BAR_DESC).findOne(4000) ||
    textContains("搜索百亿补贴").findOne(3000) ||
    className(SELECTORS.SUBSIDY_SEARCH_INPUT_CLASS).findOne(3000);

  if (!searchTrigger) {
    toastLog("[PDD] 未找到搜索框，跳过：" + game.game_title);
    return [];
  }

  safeClickNode(searchTrigger);
  humanSleep(1200, 2000);

  const inputBox = className(SELECTORS.SUBSIDY_SEARCH_INPUT_CLASS).findOne(4000);
  if (!inputBox) {
    toastLog("[PDD] 未检测到输入控件，跳过：" + game.game_title);
    return [];
  }

  inputBox.setText(game.pdd_keyword);
  humanSleep(800, 1400);

  // 【控件占位点 3】点击搜索提交
  const submitBtn = text(SELECTORS.SEARCH_SUBMIT_TEXT).findOne(3000);
  if (submitBtn) {
    safeClickNode(submitBtn);
  } else {
    KeyCode("KEYCODE_ENTER");
  }

  humanSleep(3000, 4500);

  // 【控件占位点 4】解析结果列表中的商品卡片
  const collected = [];
  const seenTitles = {};
  const listNode = className(SELECTORS.LIST_CONTAINER_CLASS).findOne(5000);

  if (!listNode) {
    toastLog("[PDD] 未找到结果列表容器，请核对 LIST_CONTAINER_CLASS");
    return [];
  }

  const cards = listNode.children();
  for (let i = 0; i < cards.length; i++) {
    if (collected.length >= CONFIG.MAX_ITEMS_PER_GAME) break;
    const card = cards[i];
    if (!card) continue;

    // 从卡片内收集所有文本节点，提取标题、价格与店铺名
    const textNodes = card.find(className("android.widget.TextView"));
    const texts = [];
    for (let j = 0; j < textNodes.length; j++) {
      const t = (textNodes[j].text() || "").trim();
      if (t) texts.push(t);
    }
    if (texts.length === 0) continue;

    // 【控件占位点 5】按特征解析价格、标题、店铺名（建议结合实际控件 id 精确替换）
    let priceCny = null;
    let itemTitle = "";
    let shopName = null;

    for (let k = 0; k < texts.length; k++) {
      const txt = texts[k];
      const priceMatch = txt.match(SELECTORS.PRICE_REGEX);
      if (priceMatch && priceCny === null) {
        priceCny = parseFloat(priceMatch[1]);
        continue;
      }
      // 长度较长且包含 Switch / 卡带 / 游戏名片段的文本通常为商品标题
      if (!itemTitle && txt.length >= 10) {
        itemTitle = txt;
        continue;
      }
      // 包含「店」「官方」「百亿补贴」等字样的短文本可作为店铺名参考
      if (
        !shopName &&
        txt.length >= 2 &&
        txt.length <= 24 &&
        /(旗舰店|专营店|直营|电玩|官方|百亿补贴|店)/.test(txt)
      ) {
        shopName = txt;
      }
    }

    if (!itemTitle || !priceCny || isNaN(priceCny)) {
      continue;
    }

    const dedupeKey = itemTitle + "@" + priceCny;
    if (seenTitles[dedupeKey]) continue;
    seenTitles[dedupeKey] = true;

    collected.push({
      game_id: game.game_id,
      game_title: game.game_title,
      pdd_keyword: game.pdd_keyword,
      item_title: itemTitle,
      shop_name: shopName || "拼多多百亿补贴商家",
      price_cny: priceCny,
      original_price: priceCny,
      currency: "CNY",
      condition: "new", // 二手/配件关键词由云端 lib/filter.ts 二次清洗拦截
      platform: "pdd_subsidy",
      product_url: null, // 若后续模拟点击「分享 -> 复制链接」可在此填入真实商品链接
      captured_at: new Date().toISOString(),
    });
  }

  toastLog(
    "[PDD] 《" + game.game_title + "》本轮提取 " + collected.length + " 条候选商品"
  );

  // 返回上一页准备搜索下一款游戏
  back();
  humanSleep(1500, 2500);
  return collected;
}

/**
 * 批量上报采集结果到云端 POST /api/ingest/physical
 */
function uploadToServer(items) {
  if (!items || items.length === 0) {
    toastLog("[UPLOAD] 本轮无有效采集数据，跳过上报");
    return;
  }

  const endpoint = CONFIG.API_BASE_URL + "/api/ingest/physical";
  toastLog("[UPLOAD] 正在上报 " + items.length + " 条记录到 " + endpoint);

  const res = http.postJson(endpoint, items, {
    headers: {
      "Content-Type": "application/json",
      "x-api-key": CONFIG.INGEST_API_KEY,
    },
  });

  if (!res) {
    throw new Error("HTTP 请求无响应，请检查网络或 API_BASE_URL");
  }

  const bodyStr = res.body.string();
  toastLog("[UPLOAD] HTTP " + res.statusCode + " -> " + bodyStr);

  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error("上报失败 HTTP " + res.statusCode + ": " + bodyStr);
  }
}

// ============================= 4. 主执行入口 =============================
function main() {
  console.show();
  toastLog("===== Switch 实体卡带百亿补贴采集任务启动 =====");

  if (
    !CONFIG.INGEST_API_KEY ||
    CONFIG.INGEST_API_KEY === "REPLACE_WITH_YOUR_INGEST_API_KEY"
  ) {
    toastLog("[ERROR] 请先在 CONFIG 中填写真实的 INGEST_API_KEY！");
    return;
  }

  const allItems = [];
  try {
    openPddSubsidyChannel();

    for (let i = 0; i < CONFIG.MONITORED_GAMES.length; i++) {
      const game = CONFIG.MONITORED_GAMES[i];
      const items = scrapeGameInSubsidy(game);
      for (let j = 0; j < items.length; j++) {
        allItems.push(items[j]);
      }
      humanSleep(2200, 4200);
    }

    uploadToServer(allItems);
    toastLog("===== 本轮采集与上报任务全部完成 =====");
  } catch (err) {
    console.error("[FATAL]", err);
    toastLog("采集任务异常：" + err);
  }
}

main();

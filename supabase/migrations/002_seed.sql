-- ============================================================================
-- 002_seed.sql
-- 任天堂 Switch 游戏最低价监控系统 - 初始种子数据
-- 包含：
--   1. 5 款热门 Switch 游戏示例（固定 UUID，支持幂等重复执行）
--   2. 拼多多防二手 / 防配件 / 防租赁默认黑名单词库
--   3. 近 30 天模拟实体与多区服数字版历史价格记录（便于直接预览折线图效果）
--   4. 2 条示例邮件提醒日志
-- 执行顺序：2（请在 001_init.sql 执行完成后运行）
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. 预置 5 款热门 Switch 游戏
-- ----------------------------------------------------------------------------
INSERT INTO public.games (
  id,
  title_zh,
  title_en,
  eshop_nsuid,
  pdd_keyword,
  cover_url,
  min_valid_price_cny,
  is_active
)
VALUES
  (
    '11111111-1111-4111-8111-000000000001',
    '塞尔达传说：王国之泪',
    'The Legend of Zelda: Tears of the Kingdom',
    '70010000063714',
    '塞尔达传说 王国之泪 switch 卡带',
    '/covers/zelda-totk.svg',
    220.00,
    TRUE
  ),
  (
    '11111111-1111-4111-8111-000000000002',
    '超级马力欧兄弟 惊奇',
    'Super Mario Bros. Wonder',
    '70010000068688',
    '超级马力欧兄弟 惊奇 switch 卡带',
    '/covers/mario-wonder.svg',
    190.00,
    TRUE
  ),
  (
    '11111111-1111-4111-8111-000000000003',
    '集合啦！动物森友会',
    'Animal Crossing: New Horizons',
    '70010000027619',
    '集合啦 动物森友会 switch 卡带',
    '/covers/animal-crossing.svg',
    180.00,
    TRUE
  ),
  (
    '11111111-1111-4111-8111-000000000004',
    '宝可梦 朱',
    'Pokemon Scarlet',
    '70010000053971',
    '宝可梦 朱 switch 卡带',
    '/covers/pokemon-scarlet.svg',
    170.00,
    TRUE
  ),
  (
    '11111111-1111-4111-8111-000000000005',
    '异度神剑3',
    'Xenoblade Chronicles 3',
    '70010000053336',
    '异度神剑3 switch 卡带',
    '/covers/xenoblade-3.svg',
    180.00,
    TRUE
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. 预置拼多多防二手 / 防配件 / 防租赁黑名单词库
-- ----------------------------------------------------------------------------
INSERT INTO public.blacklist_rules (rule_type, keyword, is_active)
VALUES
  -- 标题黑名单：二手 / 闲置 / 租赁 / 散装类
  ('title_keyword', '二手', TRUE),
  ('title_keyword', '闲置', TRUE),
  ('title_keyword', '回血', TRUE),
  ('title_keyword', '个人自用', TRUE),
  ('title_keyword', '99新', TRUE),
  ('title_keyword', '95新', TRUE),
  ('title_keyword', '九成新', TRUE),
  ('title_keyword', '租', TRUE),
  ('title_keyword', '出租', TRUE),
  ('title_keyword', '租赁', TRUE),
  ('title_keyword', '散装', TRUE),
  ('title_keyword', '裸卡', TRUE),
  ('title_keyword', '无盒', TRUE),
  ('title_keyword', '代购定金', TRUE),
  ('title_keyword', '定金', TRUE),
  ('title_keyword', '补差价', TRUE),
  ('title_keyword', '账号', TRUE),
  ('title_keyword', '共享号', TRUE),
  ('title_keyword', '数字版', TRUE),
  ('title_keyword', '兑换码', TRUE),
  -- 标题黑名单：空盒 / 配件 / 周边 / 攻略类
  ('title_keyword', '仅盒', TRUE),
  ('title_keyword', '空盒', TRUE),
  ('title_keyword', '卡盒', TRUE),
  ('title_keyword', '收纳盒', TRUE),
  ('title_keyword', '保护壳', TRUE),
  ('title_keyword', '痛贴', TRUE),
  ('title_keyword', '贴纸', TRUE),
  ('title_keyword', '手柄', TRUE),
  ('title_keyword', '摇杆帽', TRUE),
  ('title_keyword', '钢化膜', TRUE),
  ('title_keyword', '攻略', TRUE),
  ('title_keyword', '设定集', TRUE),
  ('title_keyword', 'amiibo', TRUE),
  ('title_keyword', '联动卡', TRUE),
  ('title_keyword', 'nfc卡', TRUE),
  ('title_keyword', '钥匙扣', TRUE),
  ('title_keyword', '手办', TRUE),
  ('title_keyword', '修改器', TRUE),
  -- 店铺黑名单：常见二手回收 / 租赁 / 配件专营店铺关键词
  ('shop_keyword', '二手', TRUE),
  ('shop_keyword', '回收', TRUE),
  ('shop_keyword', '租赁', TRUE),
  ('shop_keyword', '配件', TRUE),
  ('shop_keyword', '数码壳膜', TRUE)
ON CONFLICT (rule_type, keyword) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. 预置近 30 天模拟历史价格数据（若表为空才写入，防止重复执行产生冗余数据）
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.price_records LIMIT 1) THEN
    INSERT INTO public.price_records (
      game_id, format, region, condition, platform, shop_name, item_title,
      original_price, currency, price_cny, product_url, captured_at
    )
    VALUES
      -- ===================== 1. 塞尔达传说：王国之泪 =====================
      -- 实体卡带走势（历史最低 278，当前 278 -> 触及实体史低）
      ('11111111-1111-4111-8111-000000000001', 'physical', 'CN', 'new', 'pdd_subsidy', '百亿补贴电玩旗舰店', '任天堂Switch 塞尔达传说王国之泪 全新港版中文实体卡带', 318.00, 'CNY', 318.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=100001', NOW() - INTERVAL '28 days'),
      ('11111111-1111-4111-8111-000000000001', 'physical', 'CN', 'new', 'pdd_subsidy', '任天堂百亿补贴直营', 'NS 塞尔达传说 王国之泪 全新塑封 中文实体卡带', 309.00, 'CNY', 309.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=100002', NOW() - INTERVAL '22 days'),
      ('11111111-1111-4111-8111-000000000001', 'physical', 'CN', 'new', 'pdd_subsidy', '百亿补贴电玩旗舰店', '任天堂Switch 塞尔达传说王国之泪 全新港版中文实体卡带', 298.00, 'CNY', 298.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=100001', NOW() - INTERVAL '15 days'),
      ('11111111-1111-4111-8111-000000000001', 'physical', 'CN', 'new', 'pdd_subsidy', '主机玩家官方补贴店', 'Switch 塞尔达传说 王国之泪 全新日版支持中文 实体卡带', 289.00, 'CNY', 289.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=100003', NOW() - INTERVAL '8 days'),
      ('11111111-1111-4111-8111-000000000001', 'physical', 'CN', 'new', 'pdd_subsidy', '任天堂百亿补贴直营', 'NS 塞尔达传说 王国之泪 全新未拆封 中文实体卡带', 278.00, 'CNY', 278.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=100002', NOW() - INTERVAL '3 hours'),
      -- 数字版多区服走势（日本区折合最低 342，非史低，历史曾到 325）
      ('11111111-1111-4111-8111-000000000001', 'digital', 'JP', 'new', 'nintendo_eshop', 'Nintendo eShop JP', 'The Legend of Zelda: Tears of the Kingdom (JP)', 7900.00, 'JPY', 376.00, 'https://store-jp.nintendo.com/item/software/D70010000063714', NOW() - INTERVAL '26 days'),
      ('11111111-1111-4111-8111-000000000001', 'digital', 'HK', 'new', 'nintendo_eshop', 'Nintendo eShop HK', 'The Legend of Zelda: Tears of the Kingdom (HK)', 499.00, 'HKD', 462.00, 'https://ec.nintendo.com/HK/zh/titles/70010000063714', NOW() - INTERVAL '26 days'),
      ('11111111-1111-4111-8111-000000000001', 'digital', 'JP', 'new', 'nintendo_eshop', 'Nintendo eShop JP', 'The Legend of Zelda: Tears of the Kingdom (JP)', 6800.00, 'JPY', 325.00, 'https://store-jp.nintendo.com/item/software/D70010000063714', NOW() - INTERVAL '14 days'),
      ('11111111-1111-4111-8111-000000000001', 'digital', 'JP', 'new', 'nintendo_eshop', 'Nintendo eShop JP', 'The Legend of Zelda: Tears of the Kingdom (JP)', 7200.00, 'JPY', 342.00, 'https://store-jp.nintendo.com/item/software/D70010000063714', NOW() - INTERVAL '4 hours'),
      ('11111111-1111-4111-8111-000000000001', 'digital', 'HK', 'new', 'nintendo_eshop', 'Nintendo eShop HK', 'The Legend of Zelda: Tears of the Kingdom (HK)', 469.00, 'HKD', 435.00, 'https://ec.nintendo.com/HK/zh/titles/70010000063714', NOW() - INTERVAL '4 hours'),
      ('11111111-1111-4111-8111-000000000001', 'digital', 'US', 'new', 'nintendo_eshop', 'Nintendo eShop US', 'The Legend of Zelda: Tears of the Kingdom (US)', 69.99, 'USD', 506.00, 'https://www.nintendo.com/us/store/products/the-legend-of-zelda-tears-of-the-kingdom-switch/', NOW() - INTERVAL '4 hours'),

      -- ===================== 2. 超级马力欧兄弟 惊奇 =====================
      -- 实体卡带走势（历史最低 248，当前反弹至 262）
      ('11111111-1111-4111-8111-000000000002', 'physical', 'CN', 'new', 'pdd_subsidy', '百亿补贴电玩旗舰店', 'Switch 超级马力欧兄弟 惊奇 全新港版中文 实体卡带', 279.00, 'CNY', 279.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=200001', NOW() - INTERVAL '25 days'),
      ('11111111-1111-4111-8111-000000000002', 'physical', 'CN', 'new', 'pdd_subsidy', '任天堂百亿补贴直营', 'NS 超级马力欧兄弟 惊奇 全新塑封 实体卡带', 248.00, 'CNY', 248.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=200002', NOW() - INTERVAL '12 days'),
      ('11111111-1111-4111-8111-000000000002', 'physical', 'CN', 'new', 'pdd_subsidy', '百亿补贴电玩旗舰店', 'Switch 超级马力欧兄弟 惊奇 全新港版中文 实体卡带', 262.00, 'CNY', 262.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=200001', NOW() - INTERVAL '2 hours'),
      -- 数字版走势（日区促销触及史低 258）
      ('11111111-1111-4111-8111-000000000002', 'digital', 'JP', 'new', 'nintendo_eshop', 'Nintendo eShop JP', 'Super Mario Bros. Wonder (JP)', 6500.00, 'JPY', 310.00, 'https://store-jp.nintendo.com/item/software/D70010000068688', NOW() - INTERVAL '24 days'),
      ('11111111-1111-4111-8111-000000000002', 'digital', 'HK', 'new', 'nintendo_eshop', 'Nintendo eShop HK', 'Super Mario Bros. Wonder (HK)', 429.00, 'HKD', 397.00, 'https://ec.nintendo.com/HK/zh/titles/70010000068688', NOW() - INTERVAL '12 days'),
      ('11111111-1111-4111-8111-000000000002', 'digital', 'JP', 'new', 'nintendo_eshop', 'Nintendo eShop JP', 'Super Mario Bros. Wonder (JP)', 5400.00, 'JPY', 258.00, 'https://store-jp.nintendo.com/item/software/D70010000068688', NOW() - INTERVAL '4 hours'),
      ('11111111-1111-4111-8111-000000000002', 'digital', 'HK', 'new', 'nintendo_eshop', 'Nintendo eShop HK', 'Super Mario Bros. Wonder (HK)', 399.00, 'HKD', 369.00, 'https://ec.nintendo.com/HK/zh/titles/70010000068688', NOW() - INTERVAL '4 hours'),

      -- ===================== 3. 集合啦！动物森友会 =====================
      -- 实体卡带走势（历史最低 235，当前 235 -> 触及实体史低）
      ('11111111-1111-4111-8111-000000000003', 'physical', 'CN', 'new', 'pdd_subsidy', '电玩星人百亿补贴店', '任天堂Switch 集合啦动物森友会 全新中文实体卡带', 268.00, 'CNY', 268.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=300001', NOW() - INTERVAL '27 days'),
      ('11111111-1111-4111-8111-000000000003', 'physical', 'CN', 'new', 'pdd_subsidy', '任天堂百亿补贴直营', 'Switch 集合啦 动物森友会 全新港版中文卡带', 252.00, 'CNY', 252.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=300002', NOW() - INTERVAL '14 days'),
      ('11111111-1111-4111-8111-000000000003', 'physical', 'CN', 'new', 'pdd_subsidy', '任天堂百亿补贴直营', 'Switch 集合啦 动物森友会 全新港版中文卡带', 235.00, 'CNY', 235.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=300002', NOW() - INTERVAL '5 hours'),
      -- 数字版走势（墨西哥区最低 298）
      ('11111111-1111-4111-8111-000000000003', 'digital', 'JP', 'new', 'nintendo_eshop', 'Nintendo eShop JP', 'Animal Crossing: New Horizons (JP)', 6578.00, 'JPY', 314.00, 'https://store-jp.nintendo.com/item/software/D70010000027619', NOW() - INTERVAL '20 days'),
      ('11111111-1111-4111-8111-000000000003', 'digital', 'MX', 'new', 'nintendo_eshop', 'Nintendo eShop MX', 'Animal Crossing: New Horizons (MX)', 849.00, 'MXN', 298.00, 'https://www.nintendo.com/es-mx/store/products/animal-crossing-new-horizons-switch/', NOW() - INTERVAL '4 hours'),
      ('11111111-1111-4111-8111-000000000003', 'digital', 'HK', 'new', 'nintendo_eshop', 'Nintendo eShop HK', 'Animal Crossing: New Horizons (HK)', 429.00, 'HKD', 397.00, 'https://ec.nintendo.com/HK/zh/titles/70010000027619', NOW() - INTERVAL '4 hours'),

      -- ===================== 4. 宝可梦 朱 =====================
      -- 实体卡带走势（历史最低 215，当前 229）
      ('11111111-1111-4111-8111-000000000004', 'physical', 'CN', 'new', 'pdd_subsidy', '百亿补贴电玩旗舰店', 'Switch 宝可梦 朱 全新中文实体卡带 港版', 249.00, 'CNY', 249.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=400001', NOW() - INTERVAL '26 days'),
      ('11111111-1111-4111-8111-000000000004', 'physical', 'CN', 'new', 'pdd_subsidy', '主机玩家官方补贴店', 'NS 宝可梦 朱 全新未拆封 中文卡带', 215.00, 'CNY', 215.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=400002', NOW() - INTERVAL '10 days'),
      ('11111111-1111-4111-8111-000000000004', 'physical', 'CN', 'new', 'pdd_subsidy', '百亿补贴电玩旗舰店', 'Switch 宝可梦 朱 全新中文实体卡带 港版', 229.00, 'CNY', 229.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=400001', NOW() - INTERVAL '6 hours'),
      -- 数字版走势（澳区 305）
      ('11111111-1111-4111-8111-000000000004', 'digital', 'AU', 'new', 'nintendo_eshop', 'Nintendo eShop AU', 'Pokemon Scarlet (AU)', 69.95, 'AUD', 325.00, 'https://ec.nintendo.com/AU/en/titles/70010000053971', NOW() - INTERVAL '18 days'),
      ('11111111-1111-4111-8111-000000000004', 'digital', 'AU', 'new', 'nintendo_eshop', 'Nintendo eShop AU', 'Pokemon Scarlet (AU)', 65.50, 'AUD', 305.00, 'https://ec.nintendo.com/AU/en/titles/70010000053971', NOW() - INTERVAL '4 hours'),

      -- ===================== 5. 异度神剑3 =====================
      -- 实体卡带走势（历史最低 238，当前 238 -> 触及实体史低）
      ('11111111-1111-4111-8111-000000000005', 'physical', 'CN', 'new', 'pdd_subsidy', '百亿补贴电玩旗舰店', '任天堂Switch 异度神剑3 全新港版中文实体卡带', 275.00, 'CNY', 275.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=500001', NOW() - INTERVAL '23 days'),
      ('11111111-1111-4111-8111-000000000005', 'physical', 'CN', 'new', 'pdd_subsidy', '任天堂百亿补贴直营', 'NS 异度神剑3 全新中文 实体卡带', 255.00, 'CNY', 255.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=500002', NOW() - INTERVAL '11 days'),
      ('11111111-1111-4111-8111-000000000005', 'physical', 'CN', 'new', 'pdd_subsidy', '任天堂百亿补贴直营', 'NS 异度神剑3 全新中文 实体卡带', 238.00, 'CNY', 238.00, 'https://mobile.yangkeduo.com/goods.html?goods_id=500002', NOW() - INTERVAL '1 hour'),
      -- 数字版走势（日区 348，历史曾到 299）
      ('11111111-1111-4111-8111-000000000005', 'digital', 'JP', 'new', 'nintendo_eshop', 'Nintendo eShop JP', 'Xenoblade Chronicles 3 (JP)', 6260.00, 'JPY', 299.00, 'https://store-jp.nintendo.com/item/software/D70010000053336', NOW() - INTERVAL '19 days'),
      ('11111111-1111-4111-8111-000000000005', 'digital', 'JP', 'new', 'nintendo_eshop', 'Nintendo eShop JP', 'Xenoblade Chronicles 3 (JP)', 7300.00, 'JPY', 348.00, 'https://store-jp.nintendo.com/item/software/D70010000053336', NOW() - INTERVAL '4 hours'),
      ('11111111-1111-4111-8111-000000000005', 'digital', 'HK', 'new', 'nintendo_eshop', 'Nintendo eShop HK', 'Xenoblade Chronicles 3 (HK)', 429.00, 'HKD', 397.00, 'https://ec.nintendo.com/HK/zh/titles/70010000053336', NOW() - INTERVAL '4 hours');
  END IF;
END
$$;

-- ----------------------------------------------------------------------------
-- 4. 预置示例邮件发送日志（便于管理后台立即可见记录样式）
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.alert_logs LIMIT 1) THEN
    INSERT INTO public.alert_logs (
      game_id, format, previous_low_cny, new_low_cny, channel, status, sent_at
    )
    VALUES
      (
        '11111111-1111-4111-8111-000000000001',
        'physical',
        289.00,
        278.00,
        'mock',
        'mocked',
        NOW() - INTERVAL '3 hours'
      ),
      (
        '11111111-1111-4111-8111-000000000002',
        'digital',
        310.00,
        258.00,
        'mock',
        'mocked',
        NOW() - INTERVAL '4 hours'
      );
  END IF;
END
$$;

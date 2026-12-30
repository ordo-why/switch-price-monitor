-- ============================================================================
-- 001_init.sql
-- 任天堂 Switch 游戏最低价监控系统 - 核心表结构、索引、RLS 策略与汇总视图
-- 执行顺序：1（请先于 002_seed.sql 在 Supabase SQL Editor 中执行）
-- ============================================================================

-- 启用 UUID 生成扩展（Supabase 默认已启用，此处做幂等兜底）
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. 监控游戏主表：public.games
-- 存储待监控的 Switch 游戏基础信息、eShop NSUID、拼多多搜索词与防配件阈值
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title_zh TEXT NOT NULL,
  title_en TEXT NOT NULL,
  eshop_nsuid TEXT,
  pdd_keyword TEXT NOT NULL,
  cover_url TEXT,
  min_valid_price_cny NUMERIC(10, 2) NOT NULL DEFAULT 100.00
    CHECK (min_valid_price_cny >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.games IS '监控的任天堂 Switch 游戏清单';
COMMENT ON COLUMN public.games.eshop_nsuid IS 'Nintendo eShop 14 位数字商品 ID（如 70010000063714）';
COMMENT ON COLUMN public.games.pdd_keyword IS '拼多多百亿补贴采集搜索关键词';
COMMENT ON COLUMN public.games.min_valid_price_cny IS '实体卡带最低合理价格阈值（CNY），低于该值视为配件或异常价丢弃';

-- ----------------------------------------------------------------------------
-- 2. 历史价格采集记录表：public.price_records
-- 保存所有通过清洗引擎校验的有效价格，用于历史最低价计算与前端走势图绘制
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.price_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK (format IN ('physical', 'digital')),
  region TEXT NOT NULL DEFAULT 'CN',
  condition TEXT NOT NULL DEFAULT 'new' CHECK (condition IN ('new', 'used')),
  platform TEXT NOT NULL,
  shop_name TEXT,
  item_title TEXT NOT NULL,
  original_price NUMERIC(10, 2) NOT NULL CHECK (original_price > 0),
  currency TEXT NOT NULL DEFAULT 'CNY',
  price_cny NUMERIC(10, 2) NOT NULL CHECK (price_cny > 0),
  product_url TEXT,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.price_records IS '有效历史价格记录（包含实体卡带与多区服数字版）';
COMMENT ON COLUMN public.price_records.format IS '版本类型：physical（实体卡带） | digital（数字版）';
COMMENT ON COLUMN public.price_records.region IS '区服代码：实体默认 CN，数字版为 HK/JP/US/MX/AU 等';
COMMENT ON COLUMN public.price_records.condition IS '成色：new（全新） | used（二手）';
COMMENT ON COLUMN public.price_records.platform IS '来源平台：如 pdd_subsidy、nintendo_eshop';

-- ----------------------------------------------------------------------------
-- 3. 防二手 / 防配件黑名单规则表：public.blacklist_rules
-- 由 lib/filter.ts 在实体价格入库前动态加载并执行大小写不敏感匹配
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.blacklist_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_type TEXT NOT NULL CHECK (rule_type IN ('title_keyword', 'shop_keyword')),
  keyword TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_blacklist_rules_type_keyword UNIQUE (rule_type, keyword)
);

COMMENT ON TABLE public.blacklist_rules IS '实体商品数据清洗黑名单词库（支持标题词与店铺名过滤）';

-- ----------------------------------------------------------------------------
-- 4. 低价邮件提醒日志表：public.alert_logs
-- 记录每次史低触发的邮件投递状态，同时用于 24 小时冷却防轰炸校验
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.alert_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK (format IN ('physical', 'digital')),
  previous_low_cny NUMERIC(10, 2),
  new_low_cny NUMERIC(10, 2) NOT NULL CHECK (new_low_cny > 0),
  channel TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'mocked', 'failed', 'skipped_cooldown')),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.alert_logs IS '史低价格邮件提醒日志与冷却校验依据';

-- ----------------------------------------------------------------------------
-- 5. 高频查询索引
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_games_is_active
  ON public.games (is_active);

CREATE INDEX IF NOT EXISTS idx_games_eshop_nsuid
  ON public.games (eshop_nsuid)
  WHERE eshop_nsuid IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_price_records_game_format_captured
  ON public.price_records (game_id, format, captured_at DESC);

CREATE INDEX IF NOT EXISTS idx_price_records_game_format_price
  ON public.price_records (game_id, format, price_cny ASC);

CREATE INDEX IF NOT EXISTS idx_price_records_game_region_captured
  ON public.price_records (game_id, region, captured_at DESC)
  WHERE format = 'digital';

CREATE INDEX IF NOT EXISTS idx_price_records_captured_at
  ON public.price_records (captured_at DESC);

CREATE INDEX IF NOT EXISTS idx_blacklist_rules_active_type
  ON public.blacklist_rules (is_active, rule_type);

CREATE INDEX IF NOT EXISTS idx_alert_logs_game_format_sent
  ON public.alert_logs (game_id, format, sent_at DESC);

-- ----------------------------------------------------------------------------
-- 6. 价格聚合汇总视图：public.game_price_summary
-- 聚合输出每款游戏的：
--   - 当前实体最低价（取最近一次采集批次 15 分钟窗口内全新实体最低价）与历史实体最低价
--   - 当前数字最低价（先按区服取各区最新价，再跨区取最低价及对应区服）与历史数字最低价
--   - 是否触及史低标签（实体 / 数字分别判断）
-- 注：使用 security_invoker = true 确保视图查询遵循底层表的 RLS 策略
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.game_price_summary
WITH (security_invoker = true) AS
WITH
  -- 实体卡带最新采集时间戳（仅统计全新卡带）
  physical_latest_ts AS (
    SELECT
      game_id,
      MAX(captured_at) AS max_captured_at
    FROM public.price_records
    WHERE format = 'physical'
      AND condition = 'new'
    GROUP BY game_id
  ),
  -- 最近一次实体采集批次（15 分钟窗口内）的最低价记录
  current_physical AS (
    SELECT DISTINCT ON (pr.game_id)
      pr.game_id,
      pr.price_cny AS current_physical_price_cny,
      pr.shop_name AS current_physical_shop,
      pr.item_title AS current_physical_title,
      pr.product_url AS current_physical_url,
      pr.captured_at AS current_physical_captured_at
    FROM public.price_records pr
    INNER JOIN physical_latest_ts plt
      ON pr.game_id = plt.game_id
    WHERE pr.format = 'physical'
      AND pr.condition = 'new'
      AND pr.captured_at >= (plt.max_captured_at - INTERVAL '15 minutes')
    ORDER BY pr.game_id, pr.price_cny ASC, pr.captured_at DESC
  ),
  -- 实体卡带历史最低价
  hist_physical AS (
    SELECT
      game_id,
      MIN(price_cny) AS hist_physical_low_cny,
      COUNT(*)::INT AS physical_record_count
    FROM public.price_records
    WHERE format = 'physical'
      AND condition = 'new'
    GROUP BY game_id
  ),
  -- 数字版：每个游戏在每个区服的最新一条记录
  latest_digital_per_region AS (
    SELECT DISTINCT ON (game_id, region)
      game_id,
      region,
      price_cny,
      original_price,
      currency,
      product_url,
      captured_at
    FROM public.price_records
    WHERE format = 'digital'
    ORDER BY game_id, region, captured_at DESC
  ),
  -- 数字版：跨所有已监控区服取当前最低价
  current_digital AS (
    SELECT DISTINCT ON (game_id)
      game_id,
      price_cny AS current_digital_price_cny,
      region AS current_digital_region,
      original_price AS current_digital_original_price,
      currency AS current_digital_currency,
      product_url AS current_digital_url,
      captured_at AS current_digital_captured_at
    FROM latest_digital_per_region
    ORDER BY game_id, price_cny ASC, captured_at DESC
  ),
  -- 数字版历史最低价（含对应区服）
  hist_digital AS (
    SELECT DISTINCT ON (game_id)
      game_id,
      price_cny AS hist_digital_low_cny,
      region AS hist_digital_low_region
    FROM public.price_records
    WHERE format = 'digital'
    ORDER BY game_id, price_cny ASC, captured_at ASC
  ),
  hist_digital_counts AS (
    SELECT
      game_id,
      COUNT(*)::INT AS digital_record_count
    FROM public.price_records
    WHERE format = 'digital'
    GROUP BY game_id
  )
SELECT
  g.id AS game_id,
  g.title_zh,
  g.title_en,
  g.eshop_nsuid,
  g.pdd_keyword,
  g.cover_url,
  g.min_valid_price_cny,
  g.is_active,
  g.created_at,
  -- 实体卡带指标
  cp.current_physical_price_cny,
  cp.current_physical_shop,
  cp.current_physical_title,
  cp.current_physical_url,
  cp.current_physical_captured_at,
  hp.hist_physical_low_cny,
  COALESCE(hp.physical_record_count, 0) AS physical_record_count,
  (
    cp.current_physical_price_cny IS NOT NULL
    AND hp.hist_physical_low_cny IS NOT NULL
    AND cp.current_physical_price_cny <= hp.hist_physical_low_cny
  ) AS is_physical_at_low,
  -- 数字版指标
  cd.current_digital_price_cny,
  cd.current_digital_region,
  cd.current_digital_original_price,
  cd.current_digital_currency,
  cd.current_digital_url,
  cd.current_digital_captured_at,
  hd.hist_digital_low_cny,
  hd.hist_digital_low_region,
  COALESCE(hdc.digital_record_count, 0) AS digital_record_count,
  (
    cd.current_digital_price_cny IS NOT NULL
    AND hd.hist_digital_low_cny IS NOT NULL
    AND cd.current_digital_price_cny <= hd.hist_digital_low_cny
  ) AS is_digital_at_low,
  -- 综合最低现价（实体与数字两者取低）
  CASE
    WHEN cp.current_physical_price_cny IS NULL THEN cd.current_digital_price_cny
    WHEN cd.current_digital_price_cny IS NULL THEN cp.current_physical_price_cny
    ELSE LEAST(cp.current_physical_price_cny, cd.current_digital_price_cny)
  END AS best_current_price_cny,
  -- 最近一次更新时间
  GREATEST(
    COALESCE(cp.current_physical_captured_at, '1970-01-01'::TIMESTAMPTZ),
    COALESCE(cd.current_digital_captured_at, '1970-01-01'::TIMESTAMPTZ)
  ) AS last_updated_at
FROM public.games g
LEFT JOIN current_physical cp ON g.id = cp.game_id
LEFT JOIN hist_physical hp ON g.id = hp.game_id
LEFT JOIN current_digital cd ON g.id = cd.game_id
LEFT JOIN hist_digital hd ON g.id = hd.game_id
LEFT JOIN hist_digital_counts hdc ON g.id = hdc.game_id;

COMMENT ON VIEW public.game_price_summary IS '游戏双渠道当前最低价、历史最低价与史低状态聚合视图';

-- ----------------------------------------------------------------------------
-- 7. 行级安全策略（RLS）
-- 设计原则：
--   - 默认禁止匿名（anon）直连数据库读写，防止绕过应用层 PUBLIC_READ_ENABLED 开关。
--   - 已通过 Supabase Auth 登录的个人管理员（authenticated）可读写监控配置、查看价格与日志。
--   - 当 PUBLIC_READ_ENABLED=true 时，由 Next.js 服务端按只读白名单聚合展示（不暴露黑名单与日志）。
--   - 服务端采集上报与定时任务使用 Service Role Key（自动绕过 RLS）。
-- ----------------------------------------------------------------------------
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blacklist_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alert_logs ENABLE ROW LEVEL SECURITY;

-- games 表策略
DROP POLICY IF EXISTS "authenticated_select_games" ON public.games;
CREATE POLICY "authenticated_select_games"
  ON public.games FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "authenticated_insert_games" ON public.games;
CREATE POLICY "authenticated_insert_games"
  ON public.games FOR INSERT
  TO authenticated
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_update_games" ON public.games;
CREATE POLICY "authenticated_update_games"
  ON public.games FOR UPDATE
  TO authenticated
  USING (TRUE)
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_delete_games" ON public.games;
CREATE POLICY "authenticated_delete_games"
  ON public.games FOR DELETE
  TO authenticated
  USING (TRUE);

-- price_records 表策略
DROP POLICY IF EXISTS "authenticated_select_price_records" ON public.price_records;
CREATE POLICY "authenticated_select_price_records"
  ON public.price_records FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "authenticated_insert_price_records" ON public.price_records;
CREATE POLICY "authenticated_insert_price_records"
  ON public.price_records FOR INSERT
  TO authenticated
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_delete_price_records" ON public.price_records;
CREATE POLICY "authenticated_delete_price_records"
  ON public.price_records FOR DELETE
  TO authenticated
  USING (TRUE);

-- blacklist_rules 表策略
DROP POLICY IF EXISTS "authenticated_select_blacklist_rules" ON public.blacklist_rules;
CREATE POLICY "authenticated_select_blacklist_rules"
  ON public.blacklist_rules FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "authenticated_insert_blacklist_rules" ON public.blacklist_rules;
CREATE POLICY "authenticated_insert_blacklist_rules"
  ON public.blacklist_rules FOR INSERT
  TO authenticated
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_update_blacklist_rules" ON public.blacklist_rules;
CREATE POLICY "authenticated_update_blacklist_rules"
  ON public.blacklist_rules FOR UPDATE
  TO authenticated
  USING (TRUE)
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_delete_blacklist_rules" ON public.blacklist_rules;
CREATE POLICY "authenticated_delete_blacklist_rules"
  ON public.blacklist_rules FOR DELETE
  TO authenticated
  USING (TRUE);

-- alert_logs 表策略（仅允许已登录用户读取，写入由服务端任务执行）
DROP POLICY IF EXISTS "authenticated_select_alert_logs" ON public.alert_logs;
CREATE POLICY "authenticated_select_alert_logs"
  ON public.alert_logs FOR SELECT
  TO authenticated
  USING (TRUE);

-- 授予已登录用户对汇总视图的查询权限
GRANT SELECT ON public.game_price_summary TO authenticated;
GRANT SELECT ON public.game_price_summary TO service_role;

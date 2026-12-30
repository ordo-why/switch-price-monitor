# 任天堂 Switch 游戏最低价监控系统 (v1)

双渠道监控 **拼多多百亿补贴全新实体卡带** 与 **Nintendo eShop 多区服数字版**，自动过滤二手/配件异常商品、实时汇率折算人民币，并在刷新历史最低价时通过 Resend 或 SMTP 发送低价提醒邮件。

支持 **本地零配置模式（默认 `STORAGE_MODE=local`）** 与 **云端模式（`STORAGE_MODE=supabase`）** 无缝切换。

## 零配置快速启动（无需注册任何外部服务）

```bash
# 1. 安装依赖
npm install

# 2. 直接启动（默认 STORAGE_MODE=local，首次访问自动生成 data/switch-monitor.json 种子数据）
# 启动并自动打开浏览器：
npm run dev:open

# 若不需要自动打开浏览器，可改为运行：
# npm run dev
```

打开 `http://localhost:3000` 即可使用默认本地账号登录并体验全部功能（可在 `.env.local` 中修改）：
- **默认本地账号**：`admin`
- **默认本地密码**：`switch123456`

运行测试验证：

```bash
# 核心逻辑与本地持久化单元测试
npm run test:core

# 端到端实体上报模拟测试（新开终端运行）
npm run test:ingest
```

## 后续无缝切换至 Supabase 云端模式

1. 在 Supabase SQL Editor 依次执行 [`supabase/migrations/001_init.sql`](supabase/migrations/001_init.sql) 与 [`supabase/migrations/002_seed.sql`](supabase/migrations/002_seed.sql)。
2. 在 Supabase Authentication -> Users 创建个人管理员邮箱账号。
3. 复制 `.env.example` 为 `.env.local`，设置 `STORAGE_MODE=supabase` 并填入 Supabase URL / Keys、强随机 `INGEST_API_KEY` 与 `CRON_SECRET` 后重启服务即可。

import { Database, KeyRound, Terminal } from "lucide-react";

/**
 * 未配置 Supabase 环境变量时的友好初始化指引面板
 */
export function SetupNotice({ error }: { error?: string | null }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="surface-card rounded-2xl p-6 sm:p-8">
        <div className="inline-flex items-center gap-2 rounded-lg bg-[#fef2f2] px-3 py-1 text-xs font-semibold text-[#c4000f]">
          <Database className="h-3.5 w-3.5" />
          尚未连接 Supabase 数据库
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#18181b]">
          完成 3 步配置，即可启用 Switch 史低价格监控
        </h1>
        {error && (
          <p className="mt-2 rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2 text-sm text-[#991b1b]">
            当前状态：{error}
          </p>
        )}

        <ol className="mt-6 space-y-4 text-sm text-[#44403c]">
          <li className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#18181b] text-xs font-bold text-white">
              1
            </span>
            <div>
              <div className="font-semibold text-[#18181b]">
                在 Supabase SQL Editor 依次执行迁移脚本
              </div>
              <p className="mt-1 text-xs text-[#78716c]">
                先执行 <code className="rounded bg-[#f1efe9] px-1.5 py-0.5 font-mono text-[#18181b]">supabase/migrations/001_init.sql</code> 建表与创建汇总视图，再执行{" "}
                <code className="rounded bg-[#f1efe9] px-1.5 py-0.5 font-mono text-[#18181b]">supabase/migrations/002_seed.sql</code> 写入 5 款热门游戏、黑名单与模拟历史价格。
              </p>
            </div>
          </li>

          <li className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#18181b] text-xs font-bold text-white">
              2
            </span>
            <div>
              <div className="flex items-center gap-1.5 font-semibold text-[#18181b]">
                <KeyRound className="h-3.5 w-3.5" />
                复制 <code className="font-mono">.env.example</code> 为 <code className="font-mono">.env.local</code>
              </div>
              <p className="mt-1 text-xs text-[#78716c]">
                填入 <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code>、<code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>、<code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> 及采集密钥。
              </p>
            </div>
          </li>

          <li className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#18181b] text-xs font-bold text-white">
              3
            </span>
            <div>
              <div className="flex items-center gap-1.5 font-semibold text-[#18181b]">
                <Terminal className="h-3.5 w-3.5" />
                在 Supabase Auth 创建你的个人管理员邮箱账号并重启开发服务
              </div>
              <p className="mt-1 text-xs text-[#78716c]">
                如需未登录也能公开只读查看首页，可在 <code className="font-mono">.env.local</code> 中设置{" "}
                <code className="font-mono">PUBLIC_READ_ENABLED=true</code>。
              </p>
            </div>
          </li>
        </ol>
      </div>
    </div>
  );
}

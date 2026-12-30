import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PriceOverviewClient } from "@/components/PriceOverviewClient";
import { SetupNotice } from "@/components/SetupNotice";
import { getAuthState } from "@/lib/auth";
import { fetchGamePriceSummaries } from "@/lib/data";

/**
 * 价格总览页（首页 /）
 * - 默认 STORAGE_MODE=local 零配置可用（自动加载 data/switch-monitor.json 种子数据）
 * - 遵循 PUBLIC_READ_ENABLED 权限开关：false 时需先登录，true 时开放匿名只读
 */
async function OverviewContent() {
  const auth = await getAuthState();

  if (!auth.storageReady) {
    return <SetupNotice />;
  }

  if (!auth.canRead) {
    redirect("/login?next=/");
  }

  const usePublicFallback = !auth.user && auth.isPublicReadMode;
  const { data, error } = await fetchGamePriceSummaries({
    usePublicServiceFallback: usePublicFallback,
  });

  if (error) {
    return <SetupNotice error={error} />;
  }

  return (
    <PriceOverviewClient
      summaries={data}
      isAuthorizedAdmin={auth.isAuthorizedAdmin}
    />
  );
}

function OverviewSkeleton() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="h-8 w-64 rounded-lg bg-[#e5e2db]" />
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-24 rounded-xl border border-[#e5e2db] bg-white"
          />
        ))}
      </div>
      <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-52 rounded-2xl border border-[#e5e2db] bg-white"
          />
        ))}
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <OverviewContent />
    </Suspense>
  );
}

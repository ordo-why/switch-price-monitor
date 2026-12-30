import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminConsole } from "@/components/AdminConsole";
import { SetupNotice } from "@/components/SetupNotice";
import { getAuthState } from "@/lib/auth";
import { fetchAdminDashboardData } from "@/lib/data";
import { getEshopRegions, isEshopMockForced } from "@/lib/env";
import { getActiveMailChannelInfo } from "@/lib/mailer";

export const metadata: Metadata = {
  title: "管理后台",
};

/**
 * 管理后台页面（/admin）
 * 权限要求：无论 PUBLIC_READ_ENABLED 是否开启，始终强制校验管理员登录态。
 */
async function AdminContent() {
  const auth = await getAuthState();

  if (!auth.storageReady) {
    return <SetupNotice />;
  }

  if (!auth.user) {
    redirect("/login?next=/admin");
  }

  if (!auth.isAuthorizedAdmin) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="surface-card rounded-2xl p-8">
          <h1 className="text-xl font-bold text-[#18181b]">无管理员访问权限</h1>
          <p className="mt-2 text-sm text-[#57534e]">
            当前登录账号 <code className="font-mono">{auth.user.email}</code>{" "}
            不在环境变量 <code className="font-mono">ADMIN_ALLOWED_EMAILS</code>{" "}
            允许列表中。
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex rounded-xl bg-[#18181b] px-4 py-2 text-sm font-semibold text-white"
          >
            返回价格总览
          </Link>
        </div>
      </div>
    );
  }

  const data = await fetchAdminDashboardData();
  if (data.error) {
    return <SetupNotice error={data.error} />;
  }

  return (
    <AdminConsole
      storageMode={auth.storageMode}
      initialGames={data.games}
      initialBlacklist={data.blacklistRules}
      initialAlerts={data.alertLogs}
      mailInfo={getActiveMailChannelInfo()}
      eshopRegions={getEshopRegions()}
      eshopMockDefault={isEshopMockForced()}
    />
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
          <div className="h-28 rounded-2xl border border-[#e5e2db] bg-white" />
          <div className="h-96 rounded-2xl border border-[#e5e2db] bg-white" />
        </div>
      }
    >
      <AdminContent />
    </Suspense>
  );
}

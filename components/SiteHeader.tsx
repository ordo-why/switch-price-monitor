import { getAuthState } from "@/lib/auth";
import { HeaderNav } from "./HeaderNav";

/**
 * 服务端导航包装器：实时读取当前存储模式与登录态并传递给 HeaderNav
 */
export async function SiteHeader() {
  const auth = await getAuthState();

  return (
    <HeaderNav
      storageMode={auth.storageMode}
      userEmail={auth.user?.email ?? null}
      isAuthorizedAdmin={auth.isAuthorizedAdmin}
      isPublicReadMode={auth.isPublicReadMode}
    />
  );
}

export function SiteHeaderFallback() {
  return (
    <header className="sticky top-0 z-40 h-16 border-b border-[#e5e2db] bg-white/90">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-[#e60012]" />
          <div className="h-4 w-32 rounded bg-[#e5e2db]" />
        </div>
        <div className="h-8 w-20 rounded-lg bg-[#f1efe9]" />
      </div>
    </header>
  );
}

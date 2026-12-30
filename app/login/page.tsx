import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/components/LoginForm";
import { getAuthState } from "@/lib/auth";

export const metadata: Metadata = {
  title: "管理员登录",
};

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const [auth, resolvedParams] = await Promise.all([
    getAuthState(),
    searchParams,
  ]);
  const nextPath = resolvedParams.next || "/";

  if (auth.user && auth.isAuthorizedAdmin) {
    const safeNext =
      nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
    redirect(safeNext);
  }

  return (
    <LoginForm
      nextPath={nextPath}
      storageMode={auth.storageMode}
      isPublicReadMode={auth.isPublicReadMode}
      storageReady={auth.storageReady}
    />
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md px-4 py-14">
          <div className="h-96 rounded-2xl border border-[#e5e2db] bg-white" />
        </div>
      }
    >
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}

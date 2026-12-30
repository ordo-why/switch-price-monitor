import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { GameDetailClient } from "@/components/GameDetailClient";
import { SetupNotice } from "@/components/SetupNotice";
import { getAuthState } from "@/lib/auth";
import { fetchGameDetailData } from "@/lib/data";

export const metadata: Metadata = {
  title: "游戏价格走势详情",
};

async function GameDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [auth, { id }] = await Promise.all([getAuthState(), params]);

  if (!auth.storageReady) {
    return <SetupNotice />;
  }

  if (!auth.canRead) {
    redirect(`/login?next=/games/${encodeURIComponent(id)}`);
  }

  const usePublicFallback = !auth.user && auth.isPublicReadMode;
  const { summary, records, error } = await fetchGameDetailData(id, {
    usePublicServiceFallback: usePublicFallback,
  });

  if (error) {
    return <SetupNotice error={error} />;
  }

  if (!summary) {
    notFound();
  }

  return <GameDetailClient summary={summary} records={records} />;
}

function DetailSkeleton() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="h-5 w-28 rounded bg-[#e5e2db]" />
      <div className="h-60 rounded-2xl border border-[#e5e2db] bg-white" />
      <div className="h-96 rounded-2xl border border-[#e5e2db] bg-white" />
    </div>
  );
}

export default function GameDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <GameDetailContent params={params} />
    </Suspense>
  );
}

import { getStorageMode } from "../env";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "../supabase/server";
import { LocalJsonRepository } from "./local";
import { SupabaseRepository } from "./supabase";
import type { StorageRepository } from "./types";

/**
 * 数据访问层统一工厂入口（lib/db/index.ts）
 *
 * 使用方式：
 * - STORAGE_MODE=local（默认）：零配置直接读写项目内 data/switch-monitor.json
 * - STORAGE_MODE=supabase：按 scope 自动切换 RLS 会话客户端或 Service Role 客户端
 */

export type RepositoryScope = "user_session" | "admin_service" | "public_read";

let localRepoSingleton: LocalJsonRepository | null = null;

function getLocalRepository(): LocalJsonRepository {
  if (!localRepoSingleton) {
    localRepoSingleton = new LocalJsonRepository();
  }
  return localRepoSingleton;
}

export async function getRepository(
  scope: RepositoryScope
): Promise<StorageRepository> {
  const mode = getStorageMode();

  if (mode === "local") {
    return getLocalRepository();
  }

  if (scope === "admin_service" || scope === "public_read") {
    return new SupabaseRepository(createSupabaseAdminClient());
  }

  const supabase = await createSupabaseServerClient();
  return new SupabaseRepository(supabase);
}

export {
  DuplicateResourceError,
  type StorageMode,
  type StorageRepository,
} from "./types";

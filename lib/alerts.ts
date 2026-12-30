import type { StorageRepository } from "./db/types";
import { getAlertCooldownHours } from "./env";
import { sendLowPriceAlertEmail } from "./mailer";
import type {
  AlertLog,
  AlertTriggerDetail,
  PriceAlertPayload,
  PriceFormat,
} from "./types";

/**
 * 历史最低价判定与 24 小时冷却防轰炸引擎
 *
 * 触发规则：
 * 1. 仅当存在历史基准价，且最新有效价严格低于（<）该游戏同类型（physical/digital）的历史最低价时才触发。
 * 2. 冷却机制：同游戏同类型在过去 N 小时（默认 24h）内已成功发送（sent / mocked）过提醒时：
 *    - 若本次新价并未低于上次提醒的价格（>= lastAlert.new_low_cny），跳过发送并记录 skipped_cooldown；
 *    - 若本次新价再次刷新更低价（< lastAlert.new_low_cny），打破冷却立即发送！
 */

export interface AlertDecisionInput {
  previousLowCny: number | null;
  newPriceCny: number;
  recentAlert: Pick<AlertLog, "new_low_cny" | "sent_at" | "status"> | null;
  cooldownHours: number;
  now?: Date;
}

export interface AlertDecision {
  shouldAlert: boolean;
  isCooldownSkipped: boolean;
  reason: string;
}

/**
 * 纯函数判定逻辑（便于单元测试验证边界条件）
 */
export function evaluateAlertDecision(input: AlertDecisionInput): AlertDecision {
  const { previousLowCny, newPriceCny, recentAlert, cooldownHours } = input;
  const nowMs = (input.now ?? new Date()).getTime();

  if (previousLowCny === null || !Number.isFinite(previousLowCny)) {
    return {
      shouldAlert: false,
      isCooldownSkipped: false,
      reason: "首次入库作为初始历史基准价，不触发史低提醒",
    };
  }

  if (!(newPriceCny < previousLowCny)) {
    return {
      shouldAlert: false,
      isCooldownSkipped: false,
      reason: `当前价 ¥${newPriceCny.toFixed(2)} 未低于历史最低价 ¥${previousLowCny.toFixed(2)}`,
    };
  }

  if (
    recentAlert &&
    (recentAlert.status === "sent" || recentAlert.status === "mocked") &&
    cooldownHours > 0
  ) {
    const sentMs = new Date(recentAlert.sent_at).getTime();
    const cooldownMs = cooldownHours * 60 * 60 * 1000;
    const withinCooldown = Number.isFinite(sentMs) && nowMs - sentMs < cooldownMs;

    if (withinCooldown) {
      const lastAlertedLow = Number(recentAlert.new_low_cny);
      if (newPriceCny < lastAlertedLow) {
        return {
          shouldAlert: true,
          isCooldownSkipped: false,
          reason: `冷却期内刷新更低价（¥${newPriceCny.toFixed(2)} < 上次提醒 ¥${lastAlertedLow.toFixed(2)}），打破冷却立即发送`,
        };
      }
      return {
        shouldAlert: false,
        isCooldownSkipped: true,
        reason: `距离上次提醒不足 ${cooldownHours} 小时且未低于上次提醒价 ¥${lastAlertedLow.toFixed(2)}，已跳过重复发送`,
      };
    }
  }

  return {
    shouldAlert: true,
    isCooldownSkipped: false,
    reason: `刷新历史最低价：¥${previousLowCny.toFixed(2)} -> ¥${newPriceCny.toFixed(2)}`,
  };
}

/**
 * 查询历史最低价（在写入新记录之前调用，避免将本次新价混入历史基准）
 */
export async function getHistoricalLowPriceCny(
  repo: StorageRepository,
  gameId: string,
  format: PriceFormat
): Promise<number | null> {
  return repo.getHistoricalLowPriceCny(gameId, format);
}

/**
 * 评估史低状态、执行冷却检查、触发邮件发送并记录 alert_logs
 */
export async function evaluateAndDispatchLowPriceAlert(
  repo: StorageRepository,
  payload: Omit<PriceAlertPayload, "previousLowCny"> & {
    previousLowCny: number | null;
  }
): Promise<AlertTriggerDetail | null> {
  const cooldownHours = getAlertCooldownHours();
  const recentAlert = await repo.getLatestEffectiveAlert(
    payload.gameId,
    payload.format
  );

  const decision = evaluateAlertDecision({
    previousLowCny: payload.previousLowCny,
    newPriceCny: payload.newLowCny,
    recentAlert,
    cooldownHours,
  });

  if (!decision.shouldAlert) {
    if (decision.isCooldownSkipped && payload.previousLowCny !== null) {
      await repo.insertAlertLog({
        game_id: payload.gameId,
        format: payload.format,
        previous_low_cny: payload.previousLowCny,
        new_low_cny: payload.newLowCny,
        channel: "cooldown",
        status: "skipped_cooldown",
      });
      return {
        game_id: payload.gameId,
        game_title: payload.gameTitleZh,
        format: payload.format,
        previous_low_cny: payload.previousLowCny,
        new_low_cny: payload.newLowCny,
        channel: "cooldown",
        status: "skipped_cooldown",
        reason: decision.reason,
      };
    }
    return null;
  }

  const previousLowCny = payload.previousLowCny!;
  const mailResult = await sendLowPriceAlertEmail({
    ...payload,
    previousLowCny,
  });

  try {
    await repo.insertAlertLog({
      game_id: payload.gameId,
      format: payload.format,
      previous_low_cny: previousLowCny,
      new_low_cny: payload.newLowCny,
      channel: mailResult.channel,
      status: mailResult.status,
    });
  } catch (err) {
    console.error(
      "[Alerts] 写入 alert_logs 失败:",
      err instanceof Error ? err.message : String(err)
    );
  }

  return {
    game_id: payload.gameId,
    game_title: payload.gameTitleZh,
    format: payload.format,
    previous_low_cny: previousLowCny,
    new_low_cny: payload.newLowCny,
    channel: mailResult.channel,
    status: mailResult.status,
    reason: mailResult.error ?? decision.reason,
  };
}

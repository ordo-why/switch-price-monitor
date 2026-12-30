#!/usr/bin/env node
/**
 * 跨平台启动 Next.js 开发服务器并在就绪后自动打开系统默认浏览器
 * 兼容 Windows（PowerShell / CMD）、macOS 与 Linux
 *
 * 用法：
 *   npm run dev:open
 *   npm run dev:open -- -p 3001
 *   SPM_NO_BROWSER=1 node scripts/dev-open.mjs -p 3001   # 仅检测就绪，不拉起浏览器
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const extraArgs = process.argv.slice(2).filter((arg, idx) => !(idx === 0 && arg === "--"));

/** 从 CLI 参数或环境变量解析监听端口，默认 3000 */
function resolvePort(args) {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if ((arg === "-p" || arg === "--port") && args[i + 1]) {
      const parsed = Number(args[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        return parsed;
      }
    }
    if (arg.startsWith("--port=")) {
      const parsed = Number(arg.slice("--port=".length));
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        return parsed;
      }
    }
  }
  const envPort = Number(process.env.PORT);
  if (Number.isInteger(envPort) && envPort > 0 && envPort <= 65535) {
    return envPort;
  }
  return 3000;
}

/** 调用系统默认浏览器打开指定 URL（失败不阻塞开发服务器） */
function openInBrowser(url) {
  if (process.env.SPM_NO_BROWSER === "1") {
    return;
  }

  let command;
  let args;

  if (process.platform === "win32") {
    // Windows 的 start 命令必须传空标题 ""，避免将 URL 误判为窗口标题
    command = "cmd";
    args = ["/c", "start", "", url];
  } else if (process.platform === "darwin") {
    command = "open";
    args = [url];
  } else {
    command = "xdg-open";
    args = [url];
  }

  try {
    const opener = spawn(command, args, {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    opener.on("error", (err) => {
      console.warn(`[dev:open] 自动打开浏览器失败，请手动访问 ${url}：${err.message}`);
    });
    opener.unref();
  } catch (err) {
    console.warn(
      `[dev:open] 自动打开浏览器失败，请手动访问 ${url}：${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
}

/** 轮询健康检查接口，等待 Next.js 开发服务器完成启动 */
async function waitUntilReady(healthUrl, isChildAlive, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (!isChildAlive()) {
      return false;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(healthUrl, {
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(timer);
      if (res.ok) {
        return true;
      }
    } catch {
      // 服务尚未就绪，等待下次轮询
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  return false;
}

const nextBin = path.resolve(process.cwd(), "node_modules/next/dist/bin/next");
if (!fs.existsSync(nextBin)) {
  console.error("[dev:open] 未找到 Next.js 可执行文件，请先执行 npm install。");
  process.exit(1);
}

const port = resolvePort(extraArgs);
const appUrl = `http://localhost:${port}`;
const healthUrl = `${appUrl}/api/health`;

let childAlive = true;

// 直接用当前 Node 可执行文件启动 Next.js，避免 Windows cmd.exe 批处理终止提示
const child = spawn(process.execPath, [nextBin, "dev", ...extraArgs], {
  stdio: "inherit",
  env: process.env,
});

const forwardSignal = (signal) => {
  if (childAlive && !child.killed) {
    child.kill(signal);
  }
};

process.on("SIGINT", () => forwardSignal("SIGINT"));
process.on("SIGTERM", () => forwardSignal("SIGTERM"));

child.on("error", (err) => {
  childAlive = false;
  console.error("[dev:open] 启动 Next.js 开发服务器失败：", err.message);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  childAlive = false;
  if (signal) {
    process.exit(0);
  }
  process.exit(code ?? 0);
});

waitUntilReady(healthUrl, () => childAlive).then((ready) => {
  if (ready && childAlive) {
    console.log(`[dev:open] 服务已就绪，正在打开浏览器：${appUrl}`);
    openInBrowser(appUrl);
  } else if (childAlive) {
    console.warn(`[dev:open] 等待服务就绪超时，请手动访问：${appUrl}`);
  }
});

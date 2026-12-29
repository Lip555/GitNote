import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 服务端配置：仓库根 .env.local（不进 git）+ 环境变量兜底。
 * 秘密值只在服务端内存中使用，绝不下发到任何接口响应。
 */
const here = dirname(fileURLToPath(import.meta.url));
const ENV_FILE = resolve(here, '../../../.env.local');

function loadEnvFile(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (const line of readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const i = t.indexOf('=');
      if (i > 0) out[t.slice(0, i).trim()] = t.slice(i + 1).trim();
    }
  } catch {
    // 文件不存在时全走环境变量
  }
  return out;
}

const file = loadEnvFile();

function pick(key: string): string {
  return (process.env[key] ?? file[key] ?? '').trim();
}

export const config = {
  ghClientId: pick('GH_CLIENT_ID'),
  ghClientSecret: pick('GH_CLIENT_SECRET'),
  /** 服务端统一只读令牌：代理取数全站共享 5000 次/小时 */
  ghServiceToken: pick('GH_SERVICE_TOKEN'),
  sessionSecret: pick('SESSION_SECRET'),
  /** 对外可访问的 API 基址（OAuth 回调地址基于它拼出） */
  publicBase: pick('PUBLIC_BASE_URL') || 'http://localhost:4173',
  /** Web 应用地址（登录成功后跳回） */
  webBase: pick('WEB_URL') || pick('PUBLIC_BASE_URL') || 'http://localhost:4173',
  port: Number(pick('PORT') || 8080),
};

if (!config.sessionSecret) {
  config.sessionSecret = randomBytes(32).toString('hex');
  console.warn('[env] SESSION_SECRET 未配置，本次启动使用临时密钥（重启后登录态失效）');
}
if (!config.ghClientId || !config.ghClientSecret) {
  console.warn('[env] GH_CLIENT_ID / GH_CLIENT_SECRET 未配置，OAuth 登录不可用');
}
if (!config.ghServiceToken) {
  console.warn('[env] GH_SERVICE_TOKEN 未配置，/gh 代理不可用');
}

/** OAuth 回调地址（须与 GitHub OAuth App 的 Authorization callback URL 一致） */
export const OAUTH_REDIRECT_URI = `${config.publicBase}/auth/github/callback`;

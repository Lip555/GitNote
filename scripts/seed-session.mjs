// 一次性测试种子：为本地 API 注入登录会话，供浏览器验证登录态 UI。
// 会话 Cookie 经本脚本的 /seed-cookie 端点 Set-Cookie 下发（值不落对话/日志）。
// 用法：API 停止后运行；测试完执行 node scripts/seed-session.mjs --restore 还原 db.json。
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const dataFile = resolve(root, 'services/api/data/db.json');
const backupFile = `${dataFile}.uibak`;

if (process.argv.includes('--restore')) {
  if (existsSync(backupFile)) {
    copyFileSync(backupFile, dataFile);
    rmSync(backupFile, { force: true });
    console.log('db.json 已还原');
  } else {
    console.log('无备份可还原');
  }
  process.exit(0);
}

const envText = readFileSync(resolve(root, '.env.local'), 'utf8');
const SECRET = (envText.match(/^SESSION_SECRET=(.+)$/m) ?? [])[1]?.trim();
if (!SECRET) {
  console.error('SESSION_SECRET 未配置');
  process.exit(1);
}

const SID = `uisess${randomUUID().replaceAll('-', '').slice(0, 16)}`;
const USER_ID = 'ui-user-0001';
const now = Date.now();

if (existsSync(dataFile)) copyFileSync(dataFile, backupFile);
writeFileSync(
  dataFile,
  JSON.stringify(
    {
      users: [
        {
          id: USER_ID,
          login: 'uitester',
          name: 'UI Tester',
          avatar_url: 'https://avatars.githubusercontent.com/u/583231?v=4',
          created_at: now,
          last_login: now,
        },
      ],
      accounts: [{ id: 'acc-0001', user_id: USER_ID, provider: 'github', provider_uid: 'uitester', unionid: null, created_at: now }],
      sessions: [{ id: SID, user_id: USER_ID, created_at: now, last_seen: now }],
      sync: {},
      gh_cache: {},
    },
    null,
    2,
  ),
);

const sig = createHmac('sha256', SECRET).update(SID).digest('hex');
const cookie = `gn_session=${SID}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`;

// 一次性 Set-Cookie 服务：浏览器访问后把会话存入 localhost 域（各端口共享）
const server = createServer((req, res) => {
  res.writeHead(200, { 'Set-Cookie': cookie, 'Content-Type': 'text/plain' });
  res.end('ok');
});
server.listen(8081, '127.0.0.1', () => {
  console.log('[seed] db.json 已写入，Set-Cookie 就绪：http://localhost:8081/seed-cookie');
});

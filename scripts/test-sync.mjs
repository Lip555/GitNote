// 同步合并规则测试：单元（mergeSync）+ 端到端（起服务、签名 Cookie、HTTP 往返）
// 运行：node scripts/test-sync.mjs
import { spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const apiDir = resolve(here, '../services/api');
const dataFile = resolve(apiDir, 'data/db.json');
const backupFile = `${dataFile}.testbak`;

const { mergeSync, emptyPayload } = await import(pathToFileURL(resolve(apiDir, 'src/sync.ts')));

let failed = 0;
function ok(name, cond, extra = '') {
  console.log(`${cond ? '✓' : '✗'} ${name}${extra ? `  [${extra}]` : ''}`);
  if (!cond) failed++;
}

const payload = (patch = {}) => ({ ...emptyPayload(), ...patch });

// ---- 单元：合并规则 ----
const doc = (version, updated_at, p) => ({ version, updated_at, payload: payload(p) });

// 1) fast-forward（base_version 一致）：整包替换，删除传播
{
  const server = doc(3, 100, { collections: [{ id: 'c1', added_at: 1 }, { id: 'c2', added_at: 2 }] });
  const merged = mergeSync(server, {
    base_version: 3,
    updated_at: 200,
    payload: payload({ collections: [{ id: 'c2', added_at: 2 }] }),
  });
  ok('fast-forward 整包替换（删除传播）', merged.version === 4 && merged.payload.collections.length === 1 && merged.payload.collections[0].id === 'c2');
}

// 2) 分歧：逐条并集 + LWW
{
  const server = doc(5, 100, { trylist: [{ id: 'a', updated_at: 10 }, { id: 'b', updated_at: 20 }] });
  const merged = mergeSync(server, {
    base_version: 4,
    updated_at: 300,
    payload: payload({ trylist: [{ id: 'b', updated_at: 25, status: 'ing' }, { id: 'c', updated_at: 30 }] }),
  });
  const ids = merged.payload.trylist.map((x) => x.id).sort().join(',');
  const b = merged.payload.trylist.find((x) => x.id === 'b');
  ok('分歧并集 + LWW 取新', merged.version === 6 && ids === 'a,b,c' && b.status === 'ing', `ids=${ids}`);
}

// 3) prefs 随文档时间戳 LWW
{
  const server = doc(2, 100, { prefs: { lastGroup: 'geek' } });
  const newer = mergeSync(server, { base_version: 1, updated_at: 200, payload: payload({ prefs: { lastGroup: 'follow' } }) });
  const older = mergeSync(server, { base_version: 1, updated_at: 50, payload: payload({ prefs: { lastGroup: 'newbie' } }) });
  ok('prefs LWW', newer.payload.prefs.lastGroup === 'follow' && older.payload.prefs.lastGroup === 'geek');
}

// 4) 空服务端首次写入
{
  const merged = mergeSync(null, { base_version: 0, updated_at: 1, payload: payload({ trylogs: [{ id: 'l1', created_at: 1 }] }) });
  ok('首写入 base=0 fast-forward', merged.version === 1 && merged.payload.trylogs.length === 1);
}

// ---- 端到端：伪造会话走 HTTP ----
const PORT = 8123;
const SECRET = randomBytes(32).toString('hex');
const USER_ID = 'testuser';
const SESSION_ID = 'testsess00000000';
const sign = (p) => `${p}.${createHmac('sha256', SECRET).update(p).digest('hex')}`;
const cookie = `gn_session=${sign(SESSION_ID)}`;
const base = `http://127.0.0.1:${PORT}`;

const hadData = existsSync(dataFile);
if (hadData) copyFileSync(dataFile, backupFile);
writeFileSync(
  dataFile,
  JSON.stringify({
    users: [{ id: USER_ID, login: 'tester', name: '', avatar_url: '', created_at: 1, last_login: 1 }],
    accounts: [],
    sessions: [{ id: SESSION_ID, user_id: USER_ID, created_at: 1, last_seen: 1 }],
    sync: {},
    gh_cache: {},
  }),
  'utf8',
);

const server = spawn(process.execPath, ['src/server.ts'], {
  cwd: apiDir,
  env: { ...process.env, PORT: String(PORT), SESSION_SECRET: SECRET },
  stdio: 'ignore',
});

try {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${base}/health`);
      if (r.ok) break;
    } catch {
      /* 还没起来 */
    }
    await new Promise((r) => setTimeout(r, 100));
    if (i === 49) throw new Error('服务 5 秒内未启动');
  }

  const me = await fetch(`${base}/me`, { headers: { Cookie: cookie } });
  const meBody = await me.json();
  ok('E2E /me 签名 Cookie 识别会话', me.status === 200 && meBody.user.login === 'tester');

  const put1 = await fetch(`${base}/sync`, {
    method: 'PUT',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base_version: 0,
      updated_at: 1000,
      payload: payload({
        collections: [{ id: 'c1', added_at: 1, note: '' }],
        trylist: [{ id: 't1', repo: 'a/b', status: 'todo', updated_at: 10 }],
        followTags: [{ id: 'f1', label: '前端', topic: 'frontend', custom: true }],
        prefs: { lastGroup: 'follow' },
      }),
    }),
  });
  const d1 = await put1.json();
  ok('E2E 首次 PUT /sync', put1.status === 200 && d1.version === 1 && d1.payload.collections.length === 1);

  const put2 = await fetch(`${base}/sync`, {
    method: 'PUT',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base_version: 1,
      updated_at: 2000,
      payload: payload({ trylist: [{ id: 't1', repo: 'a/b', status: 'ing', updated_at: 20 }] }),
    }),
  });
  const d2 = await put2.json();
  ok('E2E fast-forward 删除传播', d2.version === 2 && d2.payload.collections.length === 0 && d2.payload.trylist[0].status === 'ing');

  const put3 = await fetch(`${base}/sync`, {
    method: 'PUT',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base_version: 0,
      updated_at: 3000,
      payload: payload({ trylist: [{ id: 't1', repo: 'a/b', status: 'done', updated_at: 30 }, { id: 't2', repo: 'c/d', status: 'todo', updated_at: 5 }] }),
    }),
  });
  const d3 = await put3.json();
  const t1 = d3.payload.trylist.find((x) => x.id === 't1');
  ok('E2E 分歧并集 LWW', d3.version === 3 && d3.payload.trylist.length === 2 && t1.status === 'done');

  const get = await fetch(`${base}/sync`, { headers: { Cookie: cookie } });
  const dg = await get.json();
  ok('E2E GET /sync 返回合并结果', get.status === 200 && dg.version === 3 && dg.payload.trylist.length === 2);

  const noAuth = await fetch(`${base}/sync`);
  ok('E2E 无 Cookie 401', noAuth.status === 401);
} catch (e) {
  ok(`E2E 运行异常：${e.message}`, false);
} finally {
  server.kill();
  if (hadData) copyFileSync(backupFile, dataFile);
  else rmSync(dataFile, { force: true });
  rmSync(backupFile, { force: true });
}

console.log(failed === 0 ? '全部通过' : `${failed} 项失败`);
process.exit(failed === 0 ? 0 : 1);

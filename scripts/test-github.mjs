import { pathToFileURL } from 'node:url';
const gh = await import(pathToFileURL(process.env.TEMP + '/github.mjs').href);
const rd = await import(pathToFileURL(process.env.TEMP + '/readme.mjs').href);

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { (c ? pass++ : fail++); console.log(c ? 'PASS' : 'FAIL', n, x); };

const readme = await gh.getReadme('astral-sh/ruff');
ok('ruff README 非空且 >1000 字符', readme.length > 1000, `len=${readme.length}`);
const cmd = rd.extractInstallCommand(readme);
ok('ruff 安装命令被解析', /ruff/.test(cmd ?? ''), cmd ?? 'null');

const vue = await gh.getReadme('vuejs/core');
ok('vue README 解码成功（不再是失败缓存）', vue.length > 500, `len=${vue.length}`);

const detail = await gh.getRepoDetail('astral-sh/ruff');
ok('详情字段完整', detail.stars > 10000 && detail.language === 'Rust' && !!detail.default_branch,
  JSON.stringify({ s: detail.stars, l: detail.language, b: detail.default_branch, rel: detail.has_release }));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

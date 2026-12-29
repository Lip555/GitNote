/**
 * M3 插件打包：
 * 1. 把单文件构建产物复制为 WorkBuddy / TRAE 技能内的本地 HTML；
 * 2. 按 GITNOTE_PAGES_URL（默认 lip520.github.io/GitNote）重写 DSH client.js 与 TRAE SKILL.md 的地址；
 * 3. 用 Compress-Archive 生成 release/dsh-gitnote.zip、release/gitnote-workbuddy.zip、release/trae-gitnote.zip。
 * 前置：已执行 npm run build（docs/index.html 存在）。
 */
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docsHtml = resolve(root, 'docs/index.html');
if (!existsSync(docsHtml)) {
  console.error('缺少 docs/index.html，请先运行 npm run build');
  process.exit(1);
}

const pagesUrl = process.env.GITNOTE_PAGES_URL || 'https://lip520.github.io/GitNote/';

// 1. WorkBuddy / TRAE 技能本地 HTML
for (const skillDir of [
  resolve(root, 'plugins/workbuddy/skills/gitnote'),
  resolve(root, 'plugins/trae/skills/gitnote'),
]) {
  mkdirSync(skillDir, { recursive: true });
  cpSync(docsHtml, resolve(skillDir, 'gitnote.html'));
}
console.log('✓ WorkBuddy / TRAE 技能 HTML 已更新');

// 2. DSH client.js 的 Pages 地址
const clientPath = resolve(root, 'plugins/dsh/client.js');
const client = readFileSync(clientPath, 'utf8').replace(
  /const PAGES_URL = "[^"]*";/,
  `const PAGES_URL = "${pagesUrl}";`,
);
writeFileSync(clientPath, client);
console.log(`✓ DSH PAGES_URL = ${pagesUrl}`);

// 2b. TRAE SKILL.md 的网页版地址
const traeSkillPath = resolve(root, 'plugins/trae/skills/gitnote/SKILL.md');
const traeSkill = readFileSync(traeSkillPath, 'utf8').replace(
  /网页版地址：<[^>]*>/,
  `网页版地址：<${pagesUrl}>`,
);
writeFileSync(traeSkillPath, traeSkill);
console.log(`✓ TRAE SKILL 网页版地址 = ${pagesUrl}`);

// 3. 打包 zip（Windows Compress-Archive；-Force 包含 .codebuddy-plugin 隐藏目录）
const releaseDir = resolve(root, 'release');
mkdirSync(releaseDir, { recursive: true });

function zipDir(srcDir, zipName) {
  const zipPath = resolve(releaseDir, zipName);
  rmSync(zipPath, { force: true });
  // 用 .NET ZipArchive 手动写条目：条目名统一用正斜杠（Compress-Archive 的反斜杠条目名跨平台解压不兼容）
  const psPath = resolve(tmpdir(), `gitnote-pack-${process.pid}-${zipName.replace(/\W/g, '')}.ps1`);
  writeFileSync(
    psPath,
    `Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression
$src = '${srcDir}'
$dst = '${zipPath}'
$zip = [System.IO.Compression.ZipFile]::Open($dst, 'Create')
try {
  Get-ChildItem -Recurse -Force -File -LiteralPath $src | ForEach-Object {
    $rel = $_.FullName.Substring($src.Length + 1).Replace('\\', '/')
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
  }
} finally {
  $zip.Dispose()
}
`,
  );
  execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${psPath}"`, { stdio: 'inherit' });
  rmSync(psPath, { force: true });
  console.log(`✓ ${zipName}`);
}

zipDir(resolve(root, 'plugins/dsh'), 'dsh-gitnote.zip');
zipDir(resolve(root, 'plugins/workbuddy'), 'gitnote-workbuddy.zip');
zipDir(resolve(root, 'plugins/trae'), 'trae-gitnote.zip');

console.log('\n完成：release/ 下三个插件包。');
console.log('DSH：插件管理添加本地目录 plugins/dsh；WorkBuddy：导入 plugins/workbuddy 或仅选 skills/gitnote；');
console.log('TRAE：通过插件市场「本地安装」导入插件包（或解压后加载 plugins/trae）。');

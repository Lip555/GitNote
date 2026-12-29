import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
const mod = await import(pathToFileURL(process.env.TEMP + '/export-script.mjs').href);
const src = mod.buildRecommendScript();
if (!src.includes('export function query') || !src.includes('export function sortItems')) {
  console.error('FAIL 缺少 query/sortItems'); process.exit(1);
}
writeFileSync(process.env.TEMP + '/gitnote-recommend.mjs', src);
const rec = await import(pathToFileURL(process.env.TEMP + '/gitnote-recommend.mjs').href);
const q = rec.query();
const items = [
  { id: 1, full_name: 'a/ts-tool', topics: ['ts'], stars: 100, language: 'TypeScript', pushed_at: new Date().toISOString() },
  { id: 2, full_name: 'b/rust-tool', topics: [], stars: 100000, language: 'Rust', pushed_at: '2020-01-01T00:00:00Z' },
  { id: 3, full_name: 'c/other', topics: [], stars: 5000, language: 'Go', pushed_at: new Date().toISOString() },
];
const sorted = rec.sortItems(items).map((i) => i.id);
console.log('query():', q);
console.log('sorted:', sorted);
console.log('PASS 推荐脚本可运行');

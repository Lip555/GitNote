import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const here = dirname(fileURLToPath(import.meta.url));

// 后端 API 本地地址（services/api，默认 8080）
const API_TARGET = process.env.API_TARGET ?? 'http://127.0.0.1:8080';
const apiProxy = Object.fromEntries(
  ['/auth', '/me', '/sync', '/gh'].map((p) => [p, { target: API_TARGET, changeOrigin: true }]),
);

// 构建产物为单文件静态页，发布流程 = build → push /docs → GitHub Pages
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  resolve: {
    alias: { '@gitnote/core': resolve(here, '../../packages/core/src') },
  },
  build: {
    outDir: resolve(here, '../../docs'),
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 100 * 1024 * 1024,
  },
  // 本地开发/预览时代理后端（登录后才用到；未登录不发这些请求）
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
});

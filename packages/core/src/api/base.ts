/**
 * 后端基址：'' = 同源（本地开发经 vite 代理转发到 services/api）。
 */
let apiBase = '';

export function setApiBase(base: string): void {
  apiBase = base.replace(/\/$/, '');
}

export function getApiBase(): string {
  return apiBase;
}

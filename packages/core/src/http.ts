/**
 * 跨端 HTTP 适配器：默认走全局 fetch，小程序注入 Taro.request 封装。
 */
export type HttpFetch = (input: string, init?: RequestInit) => Promise<Response>;

let impl: HttpFetch | null = null;

/** 注入 HTTP 实现（不注入则用全局 fetch） */
export function setHttp(fn: HttpFetch): void {
  impl = fn;
}

export function httpFetch(input: string, init?: RequestInit): Promise<Response> {
  return (impl ?? fetch)(input, init);
}

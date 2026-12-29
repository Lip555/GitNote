import { httpFetch } from '../http';
import { aiRemaining, consumeAiBudget, getApiKey, getSettings } from '../settings';

/**
 * 可选 AI 能力（F4）：用户自备密钥，浏览器直连；密钥仅存内存。
 * 不填密钥时抛出 NoApiKeyError，由 UI 引导到设置页。
 */

export class NoApiKeyError extends Error {
  constructor() {
    super('未配置 AI 密钥');
    this.name = 'NoApiKeyError';
  }
}

export class BudgetExceededError extends Error {
  constructor() {
    super('今日 AI 用量已达上限');
    this.name = 'BudgetExceededError';
  }
}

async function chat(system: string, user: string): Promise<string> {
  const key = getApiKey();
  if (!key) throw new NoApiKeyError();
  if (!consumeAiBudget()) throw new BudgetExceededError();

  const { baseUrl, model } = getSettings().ai;
  const res = await httpFetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      thinking: { type: 'disabled' },
      temperature: 0.3,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`AI 接口错误 ${res.status}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content?.trim() ?? '';
}

/** ≤100 字中文摘要 */
export async function summarizeRepo(fullName: string, description: string, readmeHead: string): Promise<string> {
  const text = [description, readmeHead.slice(0, 2500)].filter(Boolean).join('\n\n');
  const out = await chat(
    '你是开源项目分析助手。用简体中文输出不超过 100 字的客观摘要：它解决什么问题、适合谁。不要使用标题、列表或营销词。',
    `项目：${fullName}\n\n${text}`,
  );
  return out;
}

/** 批量把英文一句话简介译成简体中文：一次调用（只耗 1 次预算），输出 JSON 数组与输入顺序对齐 */
export async function translateDescs(descs: string[]): Promise<string[]> {
  const lines = descs.map((d, i) => `${i + 1}. ${d}`).join('\n');
  const out = await chat(
    '你是技术产品文案翻译。把用户给出的开源项目英文一句话简介逐条翻译成简体中文，每条不超过 60 字，不加引号。只输出一个 JSON 数组字符串（如 ["译文一","译文二"]），数组长度与输入条数一致、顺序对齐，除此之外不输出任何内容。',
    lines,
  );
  const m = out.match(/\[[\s\S]*\]/);
  const arr = m ? (JSON.parse(m[0]) as unknown) : null;
  if (!Array.isArray(arr) || arr.length !== descs.length) throw new Error('译文格式不合法');
  return arr.map((x) => String(x));
}

/** 把 Markdown 按段落切成 ≤limit 字符的块，不切开代码块 */
function splitForTranslate(md: string, limit = 3000): string[] {
  if (md.length <= limit) return [md];
  const lines = md.split('\n');
  const chunks: string[] = [];
  let buf: string[] = [];
  let len = 0;
  let inFence = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (!inFence && buf.length && len + line.length + 1 > limit) {
      chunks.push(buf.join('\n'));
      buf = [];
      len = 0;
    }
    buf.push(line);
    len += line.length + 1;
  }
  if (buf.length) chunks.push(buf.join('\n'));
  return chunks;
}

/** 翻译 README 全文为简体中文：分块逐段翻译，onProgress 报告进度（每块消耗 1 次预算） */
export async function translateReadmeFull(
  readme: string,
  onProgress?: (done: number, total: number) => void,
): Promise<string> {
  const chunks = splitForTranslate(readme);
  const out: string[] = [];
  for (let i = 0; i < chunks.length; i++) {
    out.push(
      await chat(
        '你是技术文档翻译。把用户给出的英文 Markdown 原文翻译成简体中文，保留 Markdown 结构、代码块与命令不翻译，不要加解释。若这是长文的一段，直接续译，不要加说明。',
        chunks[i],
      ),
    );
    onProgress?.(i + 1, chunks.length);
  }
  return out.join('\n\n');
}

export { aiRemaining };

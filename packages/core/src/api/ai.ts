import { httpFetch } from '../http';
import { aiRemaining, consumeAiBudget, getApiKey, getSettings } from '../settings';
import type { RepoItem } from '../types';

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

/** Claude（Anthropic Messages）协议识别：其接口不是 OpenAI 兼容的 chat/completions */
function isAnthropic(baseUrl: string): boolean {
  return /anthropic\.com/i.test(baseUrl);
}

function anthropicHeaders(key: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-api-key': key,
    'anthropic-version': '2023-06-01',
    // 浏览器直连需显式声明，否则 Anthropic 拒绝跨域请求
    'anthropic-dangerous-direct-browser-access': 'true',
  };
}

/** 从两种协议的响应里取回复文本 */
function extractReply(data: unknown, anthropic: boolean): string {
  if (anthropic) {
    const d = data as { content?: Array<{ text?: string }> };
    return (d.content ?? []).map((c) => c.text ?? '').join('').trim();
  }
  const d = data as { choices?: Array<{ message?: { content?: string } }> };
  return d.choices?.[0]?.message?.content?.trim() ?? '';
}

async function chat(system: string, user: string): Promise<string> {
  const key = getApiKey();
  if (!key) throw new NoApiKeyError();
  if (!consumeAiBudget()) throw new BudgetExceededError();

  const { baseUrl, model } = getSettings().ai;
  const base = baseUrl.replace(/\/$/, '');
  // Claude（Anthropic）走自家 Messages 协议，其余按 OpenAI 兼容 chat/completions
  const res = isAnthropic(base)
    ? await httpFetch(`${base}/v1/messages`, {
        method: 'POST',
        headers: anthropicHeaders(key),
        body: JSON.stringify({ model, max_tokens: 2048, system, messages: [{ role: 'user', content: user }] }),
      })
    : await httpFetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          // DeepSeek 系模型默认开思考，显式关闭；其他 OpenAI 兼容接口（如小米 MiMo）不传非标字段避免 400
          ...(/deepseek/i.test(model) || /deepseek/i.test(baseUrl) ? { thinking: { type: 'disabled' } } : {}),
          temperature: 0.3,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
      });
  if (!res.ok) throw new Error(`AI 接口错误 ${res.status}`);
  return extractReply(await res.json(), isAnthropic(base));
}

export interface AiTestResult {
  reply: string;
  ms: number;
}

/** F9 测试 AI 配置是否生效：最小请求验证接口/模型/密钥，不消耗每日预算、不改动已保存配置 */
export async function testAiChat(baseUrl: string, model: string, key: string): Promise<AiTestResult> {
  if (!key) throw new NoApiKeyError();
  const started = Date.now();
  const base = baseUrl.replace(/\/$/, '');
  const res = isAnthropic(base)
    ? await httpFetch(`${base}/v1/messages`, {
        method: 'POST',
        headers: anthropicHeaders(key),
        body: JSON.stringify({ model, max_tokens: 16, messages: [{ role: 'user', content: '请只回复两个字：正常' }] }),
      })
    : await httpFetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          temperature: 0,
          messages: [{ role: 'user', content: '请只回复两个字：正常' }],
        }),
      });
  if (!res.ok) throw new Error(`接口返回 ${res.status}`);
  const reply = extractReply(await res.json(), isAnthropic(base));
  if (!reply) throw new Error('接口有响应但未返回内容');
  return { reply: reply.slice(0, 40), ms: Date.now() - started };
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

/** F6 模糊搜索：把提问扩展成 2~3 个 GitHub 检索词串（1 次预算） */
export async function expandSearchQueries(question: string): Promise<string[]> {
  const out = await chat(
    '你是 GitHub 项目搜索助手。把用户的中文需求提问改写成 2 个英文仓库检索词串（每个 2~4 个词、空格分隔、覆盖不同表述角度）。只输出 JSON 数组字符串（如 ["self-hosted photo backup","photo library sync"]），不输出其他内容。',
    question,
  );
  const m = out.match(/\[[\s\S]*\]/);
  const arr = m ? (JSON.parse(m[0]) as unknown) : null;
  if (!Array.isArray(arr) || !arr.length) throw new Error('检索词格式不合法');
  return arr.slice(0, 3).map((x) => String(x));
}

export interface AiRecommend {
  full_name: string;
  capability: string;
}

/** F6 模糊搜索：按提问从候选中挑最佳项目并生成能力讲解（1 次预算） */
export async function recommendRepos(
  question: string,
  candidates: Array<Pick<RepoItem, 'full_name' | 'desc' | 'topics' | 'language' | 'stars'>>,
): Promise<AiRecommend[]> {
  const lines = candidates
    .map((c, i) => `${i + 1}. ${c.full_name}｜${c.desc || '无简介'}｜${c.language || '-'}｜${c.topics.slice(0, 5).join(',')}｜${c.stars}★`)
    .join('\n');
  const out = await chat(
    '你是开源项目选型助手。根据提问从候选列表挑出最匹配的 3~8 个项目（按匹配度降序），为每个写一句不超过 60 字的中文能力讲解（能干什么、适合谁，客观不营销）。只输出 JSON 数组字符串，元素格式 {"full_name":"仓库全名","capability":"讲解"}，仓库全名必须逐字来自候选列表，不输出其他内容。',
    `提问：${question}\n\n候选项目：\n${lines}`,
  );
  const m = out.match(/\[[\s\S]*\]/);
  const arr = m ? (JSON.parse(m[0]) as unknown) : null;
  if (!Array.isArray(arr)) throw new Error('推荐结果格式不合法');
  const valid = new Set(candidates.map((c) => c.full_name));
  return arr
    .map((x) => {
      const o = x as { full_name?: unknown; capability?: unknown };
      return { full_name: String(o.full_name ?? ''), capability: String(o.capability ?? '') };
    })
    .filter((r) => valid.has(r.full_name) && r.capability);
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

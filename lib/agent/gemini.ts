import 'server-only';
import type { Answered } from './rules';

const BASE = process.env.GEMINI_API ?? 'https://generativelanguage.googleapis.com';
/** The cheap model first. The second is used only when the first one fails. */
const MODELS = (process.env.GEMINI_MODELS ?? 'gemini-3.5-flash-lite,gemini-3.8-flash').split(',');
export const AGENT_ON = Boolean(process.env.GEMINI_API_KEY);

type Reply = { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]; error?: { message?: string } };

async function askOne(model: string, prompt: string): Promise<Answered> {
  const res = await fetch(`${BASE}/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! },
    signal: AbortSignal.timeout(25_000),
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'low' } },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Reply;
  if (!res.ok) throw new Error(`${model} ${res.status}: ${body.error?.message ?? 'no details'}`);
  const text = (body.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
  if (!text) throw new Error(`${model} sent no answer: ${body.candidates?.[0]?.finishReason ?? 'blocked'}`);
  return JSON.parse(text);
}

export async function askGemini(prompt: string): Promise<Answered> {
  if (!AGENT_ON) throw new Error('GEMINI_API_KEY is not set');
  let problem: unknown;
  for (const model of MODELS) {
    try {
      return await askOne(model.trim(), prompt);
    } catch (e) {
      problem = e;
      console.error('Agent:', e instanceof Error ? e.message : e);
    }
  }
  throw problem;
}

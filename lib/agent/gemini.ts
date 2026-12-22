import 'server-only';
import type { Answered } from './rules';

const BASE = process.env.GEMINI_API ?? 'https://generativelanguage.googleapis.com';
/** The cheap model first. The second is used only when the first one fails. */
const MODELS = (process.env.GEMINI_MODELS ?? 'gemini-3.5-flash-lite,gemini-3.8-flash').split(',');
export const AGENT_ON = Boolean(process.env.GEMINI_API_KEY);

const text = { type: 'string' };
const flag = { type: 'boolean' };
const listOf = (items: object) => ({ type: 'array', items });
const shape = (properties: Record<string, object>, required = Object.keys(properties)) => ({ type: 'object', properties, required });
/** Google holds the model to this shape, so a broken answer is rare. */
const ANSWER = shape({
  reply: text, wants_pictures: flag, show: listOf(text), missing: listOf(text),
  tell_when_back: listOf(shape({ what: text, id: text, option: text })),
  haggling: listOf(shape({ id: text, price: { type: 'integer' } })),
  order: {
    ...shape({
      items: listOf(shape({ id: text, option: text, qty: { type: 'integer' }, unit_price: { type: 'integer' } })),
      buyer_name: text, area: text, address: text, phone: text, receiver: text, gift: flag, note: text, when: text,
    }), type: ['object', 'null'],
  },
  send_payment: flag, ask_owner: { type: ['string', 'null'] },
});

type Reply = { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]; error?: { message?: string } };

async function askOne(model: string, prompt: string): Promise<Answered> {
  const res = await fetch(`${BASE}/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: ANSWER, thinkingConfig: { thinkingLevel: 'low' } },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Reply;
  if (!res.ok) throw new Error(`${model} ${res.status}: ${(body.error?.message ?? 'no details').split('\n').slice(0, 2).join(' ')}`);
  const answer = (body.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
  if (!answer) throw new Error(`${model} sent no answer: ${body.candidates?.[0]?.finishReason ?? 'blocked'}`);
  return JSON.parse(answer);
}

export async function askGemini(prompt: string): Promise<Answered> {
  if (!AGENT_ON) throw new Error('GEMINI_API_KEY is not set');
  let problem: unknown;
  // Google is sometimes too busy for a few seconds. A slow answer is better than none.
  // The whole of it has to fit in the 3 minutes that answer.ts keeps a chat for.
  for (const wait of [0, 5]) {
    if (wait) await new Promise((r) => setTimeout(r, wait * 1000));
    for (const model of MODELS) {
      try {
        return await askOne(model.trim(), prompt);
      } catch (e) {
        problem = e;
        console.error('Agent:', e instanceof Error ? e.message : e);
      }
    }
  }
  throw problem;
}

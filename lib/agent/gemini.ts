import 'server-only';
import { TYPES, type OwnerAnswer } from '@/lib/owner/rules';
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
  send_payment: flag, ask_owner: { type: ['string', 'null'] }, refund: { ...shape({ order: { type: 'integer' }, reason: text }), type: ['object', 'null'] },
  delivery_price: { type: ['integer', 'null'] }, price_for: { type: ['string', 'null'] },
  receive: { ...shape({ order: { type: 'integer' }, now: flag, when: text }), type: ['object', 'null'] },
  why_left: { ...shape({ reason: { type: 'string', enum: ['price', 'delivery', 'trust', 'other'] } }), type: ['object', 'null'] },
  more_chances: { type: ['string', 'null'], enum: ['ask', 'yes', null] },
  change_size: { ...shape({ order: { type: 'integer' }, id: text, from: text, to: text }), type: ['object', 'null'] },
});

const word = (...options: string[]) => ({ type: 'string', enum: options });
const OWNER_ANSWER = shape({
  changes: listOf(shape({
    type: word(...TYPES), shop: text, id: text, size: text, how: word('set', 'add', 'percent'), number: { type: 'integer' }, name: text, about: text,
    price: { type: 'integer' }, lowest: { type: 'integer' }, sizes: listOf(shape({ size: text, left: { type: 'integer' } })), question: text, text, takes: text,
    on: flag, to: word('packed', 'on_the_way', 'delivered'),
  }, ['type'])),
  report: { type: ['string', 'null'], enum: ['today', 'week', null] }, reply: text,
});

type Reply = { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]; error?: { message?: string } };

async function askOne<T>(model: string, prompt: string, schema: object): Promise<T> {
  const res = await fetch(`${BASE}/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, thinkingConfig: { thinkingLevel: 'low' } },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Reply;
  if (!res.ok) throw new Error(`${model} ${res.status}: ${(body.error?.message ?? 'no details').split('\n').slice(0, 2).join(' ')}`);
  const answer = (body.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
  if (!answer) throw new Error(`${model} sent no answer: ${body.candidates?.[0]?.finishReason ?? 'blocked'}`);
  return JSON.parse(answer);
}

async function askAny<T>(prompt: string, schema: object): Promise<T> {
  if (!AGENT_ON) throw new Error('GEMINI_API_KEY is not set');
  let problem: unknown;
  // Google is sometimes too busy for a few seconds. A slow answer is better than none.
  // The whole of it has to fit in the 3 minutes that answer.ts keeps a chat for.
  for (const wait of [0, 5]) {
    if (wait) await new Promise((r) => setTimeout(r, wait * 1000));
    for (const model of MODELS) {
      try {
        return await askOne<T>(model.trim(), prompt, schema);
      } catch (e) {
        problem = e;
        console.error('Agent:', e instanceof Error ? e.message : e);
      }
    }
  }
  throw problem;
}
/** For chats with buyers. */
export const askGemini = (prompt: string) => askAny<Answered>(prompt, ANSWER);
/** For the owner's own chat. */
export const askForOwner = (prompt: string) => askAny<OwnerAnswer>(prompt, OWNER_ANSWER);

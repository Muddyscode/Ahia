'use server';
import { after } from 'next/server';
import { answer } from '@/lib/agent/answer';
import { buyMore, checkoutOf, payFor, practicePay, stageOf, type Choice } from '@/lib/checkout';

/** The key in the address is what lets a buyer in. Everything they send is checked again against the records. */
export const pay = async (key: string, choice: Choice) => payFor(String(key), choice);
export const stage = async (key: string) => stageOf(String(key));
export const more = async (key: string) => buyMore(String(key));
export const again = async (key: string) => checkoutOf(String(key));
export async function practise(key: string) {
  const chat = await practicePay(String(key));
  if (chat) after(() => answer(chat, { pause: 0 }));
  return stageOf(String(key));
}

import type { AppKey, IconName } from '@/components/icons';
import type { GoodsKey } from './goods';

/** What Ahia did behind the counter when a message went out. */
export type Note = [IconName, string];
export type Line =
  | { who: 'buyer' | 'shop' | 'comment'; text: string; notes?: Note[] }
  | { who: 'picture'; goods: GoodsKey; notes?: Note[] }
  | { who: 'pay'; amount: string; notes?: Note[] };
export type Chat = { app: AppKey; shop: string; lines: Line[] };

export const APP_NAMES: Record<AppKey, string> = { wa: 'WhatsApp', tg: 'Telegram', ig: 'Instagram', tt: 'TikTok' };

const buyer = (text: string, ...notes: Note[]): Line => ({ who: 'buyer', text, notes });
const shop = (text: string, ...notes: Note[]): Line => ({ who: 'shop', text, notes });
const comment = (text: string, ...notes: Note[]): Line => ({ who: 'comment', text, notes });
const picture = (goods: GoodsKey): Line => ({ who: 'picture', goods });
const pay = (amount: string, ...notes: Note[]): Line => ({ who: 'pay', amount, notes });

/** Each app shows a different thing Ahia can do, so no two chats tell the same story. */
export const LANDING_CHATS: Chat[] = [
  {
    app: 'wa',
    shop: 'Ziva Wears',
    lines: [
      buyer('Hi, do you have the white sneakers in 43?', ['box', 'Checked stock. 2 pairs in 43']),
      shop('Yes, we have 43. They are ₦20,000. Want to see them?'),
      buyer('Yes please'),
      picture('shoe'),
      buyer('Can you do 18?', ['price', 'Your lowest price is ₦18,500. It holds']),
      shop('I can do ₦18,500 for you. Where should we bring them?'),
      buyer('Yaba'),
      shop('₦21,000 for everything, brought to you in Yaba today.'),
      pay('₦21,000', ['bike', 'Kunle booked, at the charge you set']),
      shop('We have your payment, thank you! Kunle will call you before 4.'),
    ],
  },
  {
    app: 'tg',
    shop: 'Mama Tee Kitchen',
    lines: [
      buyer('Abeg una get jollof today?', ['box', "Checked today's pot. Jollof is on"]),
      shop('We get am. Jollof and chicken na ₦4,500. You want am?'),
      buyer('Yes, two. E go tey?', ['chat', 'Buyer spoke Pidgin, so Ahia did too']),
      shop('40 minutes. Where you dey?'),
      buyer('Surulere'),
      shop('Two plates, ₦10,500 for everything.'),
      pay('₦10,500', ['bike', 'Rider told: two plates, Surulere']),
      shop('We don see your money. Your food dey come!'),
    ],
  },
  {
    app: 'ig',
    shop: 'Ziva Wears',
    lines: [
      comment('How much?', ['chat', 'Answered a comment on your post']),
      shop('Hi Amaka! The sunglasses are ₦15,000. For you, or a gift?'),
      buyer('A gift for my sister'),
      picture('glasses'),
      shop('We can send them straight to her, with a note from you.', ['gift', 'Gift noticed. Price stays off the parcel']),
      buyer('Perfect. Ada, in Lekki'),
      pay('₦17,500', ['bike', 'Rider booked for Lekki']),
      shop('Done! Ada will not see the price.'),
    ],
  },
  {
    app: 'tt',
    shop: 'Ziva Wears',
    lines: [
      comment('Is this still available?', ['box', 'Checked stock. 5 left']),
      shop('Yes! The headphones are ₦32,000.'),
      picture('headphones'),
      buyer('I want two. One black, one white', ['box', 'Two set aside while the buyer pays']),
      shop('₦64,000 for the two. Where are they going?'),
      buyer('Ikeja'),
      pay('₦66,500', ['box', 'Stock updated everywhere. 3 left']),
      shop('Paid, thank you. They leave this evening.'),
    ],
  },
];

/** What "Ask or buy" previews in the demo shop. */
export const DEMO_CHATS: Record<GoodsKey, Chat> = {
  shoe: LANDING_CHATS[0],
  glasses: LANDING_CHATS[2],
  headphones: LANDING_CHATS[3],
  phone: {
    app: 'wa',
    shop: 'Ziva Wears',
    lines: [
      buyer('Is the 128 GB phone new?'),
      shop('Yes, new and sealed, ₦185,000. We have 3 left.'),
      picture('phone'),
      buyer('Can I pay and pick up?'),
      shop('Of course. We are at Adeniran Ogunsanya, open till 7.'),
      pay('₦185,000'),
      shop('Payment received. Your phone is waiting for you.'),
    ],
  },
};

# Ahia

A shop that sells through chat. Buyers write in the apps they already use; Ahia answers, agrees a price the seller allows, takes the payment and books the rider.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000, in test mode
npm test
npm run typecheck
npm run live       # plays test chats on Google's real models, about 4 minutes on the free plan
npm run build
```

Needs Node 22 or newer. No keys or accounts are needed for test mode: it keeps its data in `.data/`, shows sign-in codes on the screen and lets a seller make pretend sales. No real money moves. Delete `.data/` to start again.

To see the admin pages, start it with your own number: `ADMIN_PHONES=+2348035550142 npm run dev`, then sign in at `/open` with that number.

For a real database, copy `.env.example` to `.env`, fill in `DATABASE_URL` (any Postgres, such as Neon), and run `npm run migrate`. Sign-in codes cannot be sent outside test mode yet.

## Switch on the agent

Copy `.env.example` to `.env`, then fill in:

1. `GEMINI_API_KEY`, from [Google AI Studio](https://aistudio.google.com/apikey). Then open More, Try it in the dashboard and play the buyer.
2. `TELEGRAM_BOT_TOKEN`: write to @BotFather in Telegram, send `/newbot`, and copy the token it gives you. Shops that chose Telegram then open this bot from their shop page. One bot serves every shop, and the link tells it which one.

Restart the site after changing `.env`. Nothing needs to be online: the site asks Telegram for new messages. In test mode the Pay button in the chat only pretends.

## What is here

| Page | Where |
| --- | --- |
| `/` landing page | `components/landing` |
| `/shop/ziva-wears` demo shop, `/shop/...` each seller's own page | `components/shop` |
| `/open` sign in and set up a shop, in 7 steps | `app/open` |
| `/pay/...` one price, one button | `app/pay` |
| `/dashboard` for sellers | `app/dashboard`, `components/dash` |
| `/admin` for Ahia | `app/admin`, `components/admin` |

- `db/` holds the tables, in plain Postgres. `lib/db.ts` is the only file that knows which database is used.
- `lib/my-shop.ts` finds the signed-in owner's shop. Every dashboard page and change goes through it.
- `lib/shop-data.ts` reads and changes shops. `recordPaidSale` takes the stock and records the order in one step.
- `lib/agent/` is the seller: `prompt.ts` is how it talks, `rules.ts` checks every answer before it goes out, `answer.ts` runs the chat. The model writes the words; the code decides price, stock and payment.
- `lib/payments.ts` keeps goods aside for 30 minutes and marks orders paid. Only a confirmed payment does that.
- `lib/money.ts` holds the fee: 2% of the goods, from ₦100 to ₦5,000.

Not connected yet: WhatsApp, Instagram, Bachs payments, payouts, refunds of real money, and running the shop by message.

- `lib/turntable.ts` draws every turning 3D product with one shared renderer and falls back to a still picture.
- `lib/chats.ts` holds the sample chats, and `components/chat-phone.tsx` plays them.
- `lib/shops.ts` holds the six shop colours and the demo shop.

Every animation has a calm version for people who ask their device for less motion.

## Credits

3D models: "Materials Variants Shoe" by Shopify (recoloured) and "Sunglasses Khronos", from the Khronos sample models, CC BY 4.0. Keep the credit in the footer while they are used.

# Ahia

A shop that sells through chat. Buyers write in the apps they already use; Ahia answers, agrees a price the seller allows, takes the payment and books the rider.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000, in test mode
npm test
npm run check      # types, lint, tests, build, and every page on a small phone
npm run prove      # puts every old bug back, and expects a check to catch it
npm run live       # plays test chats on Google's real models, about 4 minutes on the free plan
npm run live:owner # the same, for an owner running two shops by message
npm run build
```

Needs Node 22 or newer. No keys or accounts are needed for test mode: it keeps its data in `.data/`, shows sign-in codes on the screen and lets a seller make sample sales. No real money moves. Delete `.data/` to start again.

To see the admin pages, start it with your own number: `ADMIN_PHONES=+2348035550142 npm run dev`, then sign in at `/open` with that number.

For a real database, copy `.env.example` to `.env`, fill in `DATABASE_URL` (any Postgres, such as Neon), and run `npm run migrate`. Sign-in codes cannot be sent outside test mode yet.

## Switch on the agent

Copy `.env.example` to `.env`, then fill in:

1. `GEMINI_API_KEY`, from [Google AI Studio](https://aistudio.google.com/apikey). Then open More, Try it in the dashboard and play the buyer.
2. `TELEGRAM_BOT_TOKEN`: write to @BotFather in Telegram, send `/newbot`, and copy the token it gives you. Shops that chose Telegram then open this bot from their shop page. One bot serves every shop, and the link tells it which one.
3. `BACHS_SECRET_KEY`: a key from the Bachs sandbox, with the permissions View payments, Create & charge, View refund and Issue refund. The buyer then gets a bank account for that one order in the chat, and a button for card, OPay and every other way your Bachs account has. In the sandbox a transfer is paid by itself after a few seconds, card 4000 0000 0000 0002 is declined, and any other card works. Without a key the Pay button marks the order paid at once.

With `SITE_URL` set, the chat sends one Check out button. It opens `/checkout/[key]`, where the buyer switches delivery on or off, sees one total and pays. `lib/checkout.ts` holds its rules and `DELIVERY_STARTS_ON` in `lib/delivery.ts` says how the switch starts. Telegram opens only https pages, so without such an address the chat settles delivery and payment in words, as before. Bachs still takes the money: `lib/pay-text.ts` writes what the buyer reads, `lib/bachs.ts` talks to Bachs, and an order is paid only when Bachs itself says so. The bank account comes from `POST /v1/checkout-sessions/{id}/confirm`, which works but is not in Bachs' guides; if it ever stops, buyers get the button with transfers in it. `npm run live:pay` plays real sales on the sandbox.

To run your shop from Telegram, open More, Text Ahia and connect your own Telegram.

Restart the site after changing `.env`. Nothing needs to be online: the site asks Telegram for new messages.

## Bugs happen once

GitHub runs all checks after every push (`.github/workflows/checks.yml`). When you fix a bug:

1. Pick the simplest check that would have caught it: a type, then a lint rule, then a table rule, then a small test, and a browser only if nothing else can see it.
2. Add the bug to `checks/old-bugs.ts`, as the edit that brings it back. `npm run prove` then expects a check to fail, for good.

Table files in `db/` never change once they are pushed; put changes in a new file. `npm run screens` finds new pages by itself. What the real model says is not checked on GitHub: play it with `npm run live`.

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
- `lib/owner/` is the owner's own chat, for running every shop they have by message. The model works out what they want; `rules.ts` checks it against the records and what the owner really wrote; `chat.ts` does it and writes what changed. Refunds, removals and big price cuts wait for a YES that only code can accept. `news.ts` writes reports and alerts, with no model.
- `lib/bachs.ts` opens payment pages and asks Bachs whether they were paid. `lib/find-payments.ts` keeps asking, so a lost notice does no harm. A test key never pays for a real order, and a live key never takes money for a test.
- `lib/zones.ts` holds the ready zones for Rivers, Lagos and Abuja, and where each list came from. It has no prices, because those are the seller's rider's.
- A delivery that is refused at the door: the seller says on the order whose doing it was. If the buyer did not want it, the delivery money stays with the rider and the seller decides about the goods money. If the wrong thing was sent, all of it goes back.
- `lib/delivery.ts` holds what delivery costs. Each zone has the rider's price and their lowest. A chance is one delivery at the lowest: `CHANCES` a month, counted in each shop or across Ahia (`CHANCES_IN`), and `PLAN` is the subscription: 10 a month in all, the free ones counted in (`on: false` switches them off). `lib/chances.ts` counts and sells them. A chance is used when the order is paid.
- `lib/riders.ts` tells the seller's own rider about an order on Telegram: once when it is paid, and again with the address when the buyer can receive it. It writes only about test orders until the line that says so is taken out.
- `lib/ready.ts` asks a buyer whether they can receive a packed order before the rider leaves: once more after an hour, on hold an hour later, and again each morning for three days. The seller can always send it anyway.
- `lib/leavers.ts` asks buyers who chose something and went quiet what stopped them, once in 30 days. `lib/agent/moments.ts` is what the agent may do about it, and about everything above.
- `lib/saved.ts` works out what Ahia saved a shop, and says at the top exactly what counts.
- `lib/payments.ts` keeps goods aside for 30 minutes and marks orders paid. Only a confirmed payment does that.
- `lib/money.ts` holds the fee: 2% of the goods, from ₦100 to ₦5,000. It also adds Bachs' charge to a transfer, which the buyer pays: 1.5%, at most ₦2,000. On Bachs' own page (card, OPay and the rest) the seller pays it. If Bachs changes its transfer price, change it here.

Not connected yet: WhatsApp, Instagram, payouts, and refunds of real money. Alerts and the end-of-day report run on a timer inside the site, so a host that sleeps between visits needs a scheduled call to `tellOwners`.

- `lib/turntable.ts` draws every turning 3D product with one shared renderer and falls back to a still picture.
- `lib/chats.ts` holds the sample chats, and `components/chat-phone.tsx` plays them.
- `lib/shops.ts` holds the six shop colours and the demo shop.

Every animation has a calm version for people who ask their device for less motion.

## Credits

3D models: "Materials Variants Shoe" by Shopify (recoloured) and "Sunglasses Khronos", from the Khronos sample models, CC BY 4.0. Keep the credit in the footer while they are used.

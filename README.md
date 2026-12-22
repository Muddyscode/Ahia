# Ahia

A shop that sells through chat. Buyers write in the apps they already use; Ahia answers, agrees a price the seller allows, takes the payment and books the rider.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck
npm run build
```

Needs Node 22 or newer. No keys or accounts are needed yet.

## What is here

| Page | Where |
| --- | --- |
| `/` landing page | `components/landing` |
| `/shop/ziva-wears` demo shop | `components/shop` |
| `/open` placeholder for shop setup | `app/open` |

- `lib/turntable.ts` draws every turning 3D product with one shared renderer and falls back to a still picture.
- `lib/chats.ts` holds the sample chats, and `components/chat-phone.tsx` plays them.
- `lib/shops.ts` holds the six shop colours and the demo shop.

Every animation has a calm version for people who ask their device for less motion.

## Credits

3D models: "Materials Variants Shoe" by Shopify (recoloured) and "Sunglasses Khronos", from the Khronos sample models, CC BY 4.0. Keep the credit in the footer while they are used.

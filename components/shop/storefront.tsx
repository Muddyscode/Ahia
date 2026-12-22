'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ChatPhone, useChat } from '@/components/chat-phone';
import { Icon, Mark } from '@/components/icons';
import { TurningItem } from '@/components/turning-item';
import { DEMO_CHATS } from '@/lib/chats';
import { GOODS, GOODS_KEYS, type GoodsKey } from '@/lib/goods';
import { COLOURS, type Colour, type Shop } from '@/lib/shops';
import { useNear } from '@/lib/use-near';
import '@/components/item.css';
import './storefront.css';

const STEPS = [100, 72, 46, 22, 0, 0];

export function Storefront({ shop }: { shop: Shop }) {
  const [colour, setColour] = useState<Colour>(shop.colour);
  const [asking, setAsking] = useState<GoodsKey | null>(null);
  const { root, near, handlers } = useNear(GOODS_KEYS.length);
  const c = COLOURS[colour];

  return (
    <main className="storefront" style={{ '--sc': c.main, '--sd': c.deep } as React.CSSProperties}>
      <div className="hero-shop">
        {shop.demo && (
          <div className="demo-bar">
            <Link className="logo" href="/" aria-label="Back to Ahia"><Mark /></Link>
            <span>Demo shop. Pick the seller’s colour</span>
            <div className="colours" role="group" aria-label="Shop colour">
              {(Object.keys(COLOURS) as Colour[]).map((k) => (
                <button key={k} aria-label={COLOURS[k].name} aria-pressed={k === colour} style={{ '--x': COLOURS[k].main } as React.CSSProperties} onClick={() => setColour(k)} />
              ))}
            </div>
          </div>
        )}
        {/* Remounted for each colour, so the new picture fades in. */}
        <img key={colour} src={`/img/s-${colour}-all.webp`} alt="Steps holding sneakers, a knit, a phone and a parcel" />
        <div className="hero-text">
          <h1>{shop.name}</h1>
          <p>{shop.line}</p>
          <button className="btn white" onClick={() => setAsking('shoe')}>Chat with the shop <Icon name="arrow" /></button>
        </div>
        <div className="edge" aria-hidden="true">{STEPS.map((h, i) => <i key={i} style={{ '--h': h } as React.CSSProperties} />)}</div>
      </div>

      <div className="wares" ref={root}>
        {GOODS_KEYS.map((k, i) => (
          <article key={k} className={`item ${near === i ? 'near' : ''}`} {...handlers(i)}>
            <div className="pad"><TurningItem goods={k} near={near === i} /><div className="plate" /></div>
            <div className="about">
              <b>{GOODS[k].name}</b>
              <div className="price">{GOODS[k].price}</div>
              <div className="left">{GOODS[k].left}</div>
              <button className="btn" onClick={() => setAsking(k)}>Ask or buy</button>
            </div>
          </article>
        ))}
      </div>
      <ChatPreview goods={asking} onClose={() => setAsking(null)} />
    </main>
  );
}

/** A real shop opens the buyer's own chat app here. The demo shows what happens there. */
function ChatPreview({ goods, onClose }: { goods: GoodsKey | null; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const chat = DEMO_CHATS[goods ?? 'shoe'];
  const play = useChat(chat, goods !== null);

  useEffect(() => {
    if (goods && !box.current!.open) box.current!.showModal();
    if (!goods) box.current!.close();
  }, [goods]);

  return (
    <dialog className="preview" ref={box} aria-label="Chat preview" onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <button className="close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
      <p>In a real shop, this opens in the buyer’s own chat app.</p>
      <ChatPhone chat={chat} play={play} />
    </dialog>
  );
}

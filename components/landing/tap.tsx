'use client';
import { useState } from 'react';
import { AppIcon, Icon } from '@/components/icons';
import { naira } from '@/lib/money';
import { SAMPLE, SAMPLE_KEYS, type SampleKey } from '@/lib/sample';

/** Tap an item on the shop page, and the chat opens with the first message already written. */
export function Tap() {
  const [key, setKey] = useState<SampleKey>('sneakers');
  const s = SAMPLE[key];
  return (
    <section className="wrap tap" id="tap">
      <div className="words">
        <h2>They tap it on your page. They finish it in WhatsApp.</h2>
        <p className="lead soft-text">The first message writes itself, so you never hear “which one?” Ahia answers as your shop, agrees the price and takes the payment.</p>
        <div className="choose" role="group" aria-label="Tap an item">
          {SAMPLE_KEYS.map((k) => (
            <button key={k} aria-pressed={k === key} aria-label={`${SAMPLE[k].name}, ${naira(SAMPLE[k].price)}`} onClick={() => setKey(k)}><img src={SAMPLE[k].photo} alt="" loading="lazy" /></button>
          ))}
        </div>
        <p className="soon">This is how it will look. Telegram comes first, then WhatsApp.</p>
      </div>
      <div className="hand" aria-live="polite">
        <div className="from" key={`f-${key}`}>
          <img src={s.photo} alt={s.alt} loading="lazy" />
          <div className="price-card"><b>{naira(s.price)}</b><span>{s.name}</span><em><AppIcon app="wa" size={18} />Buy on WhatsApp</em></div>
        </div>
        <div className="into" key={`i-${key}`}>
          <p className="who"><i>Z</i><span><b>Ziva Wears</b>Ahia answers for this shop</span></p>
          <p className="said me dark">Hi Ziva Wears, I want the {s.short} ({naira(s.price)}).</p>
          <p className="said">Hello! Yes, {s.size ? `${s.size} is in` : 'we have one left'}. Should we deliver, or will you pick it up?</p>
          <p className="said me dark">{s.offer}</p>
          <p className="write"><span>Message</span><i><Icon name="arrow" size={20} /></i></p>
        </div>
      </div>
    </section>
  );
}

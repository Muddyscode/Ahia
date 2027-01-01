'use client';
import { useState } from 'react';
import { naira } from '@/lib/money';
import { SAMPLE } from '@/lib/sample';

const s = SAMPLE.adire;
/** ₦16,000 is asked and ₦14,000 is the lowest. */
const OFFERS = [
  [13000, '₦13,000 last.', '₦14,000 is the last I can do. At that price it’s yours today.'],
  [14500, '₦14,500 last. I’m paying now.', 'Deal. ₦14,500 for the adire shirt.'],
  [16000, '₦16,000 is fine. Send it.', 'Thank you. Medium or large?'],
] as const;

export function Bargain() {
  const [at, setAt] = useState(1);
  const [, said, answer] = OFFERS[at];
  return (
    <section className="wrap bargain" id="price">
      <div className="words">
        <h2>You name the last price. Ahia holds it.</h2>
        <p className="lead soft-text">Buyers will always price it. Tap an offer and watch. Your lowest stays between you and Ahia.</p>
        <div className="offers" role="group" aria-label="Make an offer">
          {OFFERS.map(([n], i) => <button key={n} className="btn line" aria-pressed={i === at} onClick={() => setAt(i)}>{naira(n)}</button>)}
        </div>
        <div className="answer" aria-live="polite" key={at}><p className="said me mist">{said}</p><p className="said lamp">{answer}</p></div>
      </div>
      <div className="shot"><img src={s.photo} alt={s.alt} loading="lazy" /><div className="price-card over lands"><b>{naira(s.price)}</b><span>{s.name}</span></div></div>
    </section>
  );
}

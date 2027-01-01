'use client';
import { useState } from 'react';
import { AppIcon, Icon } from '@/components/icons';
import { naira } from '@/lib/money';
import { SAMPLE, SAMPLE_KEYS, type SampleKey } from '@/lib/sample';

/** One sale, from the tap to the money. The line about apps must be true on the day the site opens. */
export function Sell() {
  const [key, setKey] = useState<SampleKey>('sneakers');
  const s = SAMPLE[key];
  return (
    <section className="wrap tap">
      <div className="words">
        <h2>They tap it. They price it. It’s sold.</h2>
        <div className="choose" role="group" aria-label="Pick an item">
          {SAMPLE_KEYS.map((k) => (
            <button key={k} aria-pressed={k === key} aria-label={`${SAMPLE[k].name}, ${naira(SAMPLE[k].price)}`} onClick={() => setKey(k)}><img src={SAMPLE[k].photo} alt="" loading="lazy" /></button>
          ))}
        </div>
        <p className="lead apps"><span><AppIcon app="tg" size={30} /><AppIcon app="fb" size={30} /><AppIcon app="wa" size={30} /></span>On Telegram now. Facebook and WhatsApp next, and more coming.</p>
      </div>
      <div className="hand" aria-live="polite">
        <div className="from" key={`f-${key}`}>
          <img src={s.photo} alt={s.alt} loading="lazy" />
          <div className="price-card"><b>{naira(s.price)}</b><span>{s.name}</span><em>Buy it</em></div>
        </div>
        <div className="into" key={`i-${key}`}>
          <p className="who"><i>Z</i><b>Ziva Wears</b></p>
          <p className="said me dark">I want this one. {s.offer}</p>
          <p className="said">{naira(s.deal)} and it’s yours.</p>
          <p className="said me dark">Oya, I’m taking it</p>
          <p className="sold"><Icon name="tick" />Paid {naira(s.deal)}</p>
        </div>
      </div>
    </section>
  );
}

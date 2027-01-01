'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { AppIcon, Icon, Mark } from '@/components/icons';
import { naira } from '@/lib/money';
import { lessMotion } from '@/lib/motion';
import { SAMPLE, SAMPLE_DELIVERY as D, type SampleKey } from '@/lib/sample';
import { DEMO_SHOP } from '@/lib/shops';
import './chat.css';

const SPOTS = ['Ziva Wears, Surulere', 'Tejuosho Market, Yaba'];

/** Counts a total to its new figure, like a till. */
function useCount(to: number) {
  const [shown, setShown] = useState(to);
  const now = useRef(to);
  useEffect(() => {
    const from = now.current;
    const length = lessMotion() ? 1 : 420;
    let frame = 0;
    let start: number | undefined;
    const step = (t: number) => {
      start ??= t;
      const k = Math.min(1, (t - start) / length);
      now.current = Math.round(from + (to - from) * (1 - (1 - k) ** 3));
      setShown(now.current);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    if (from !== to) frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to]);
  return shown;
}

/** One sale, as a buyer sees it. */
export function SampleChat({ item }: { item: SampleKey }) {
  const s = SAMPLE[item];
  const [deliver, setDeliver] = useState(D.startsOn);
  const [spot, setSpot] = useState(SPOTS[0]);
  const [paid, setPaid] = useState(false);
  const total = s.deal + (deliver ? D.price : 0);
  const shown = useCount(total);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (paid) end.current?.scrollIntoView({ behavior: lessMotion() ? 'auto' : 'smooth', block: 'end' }); }, [paid]);

  return (
    <div className="room">
      <aside>
        <Link className="logo" href="/"><Mark />Ahia</Link>
        <div className="shot"><img src={s.photo} alt={s.alt} /><div className="price-card"><b>{naira(s.deal)}</b><span>Agreed. Was {naira(s.price)}</span></div></div>
      </aside>
      <main>
        <header>
          <Link className="to-shop" href={`/shop/${DEMO_SHOP.slug}`} aria-label="Back to the shop"><Icon name="left" /></Link>
          <span className="face">Z</span>
          <div><h1>{DEMO_SHOP.name}</h1><p>Ahia answers for this shop</p></div>
          <AppIcon app="tg" size={26} />
        </header>
        <div className="thread">
          <p className="day">A sample chat</p>
          <p className="said me dark">Hi {DEMO_SHOP.name}, I want the {s.short} ({naira(s.price)}).</p>
          <div className="ware"><img src={s.photo} alt="" /><div><b>{naira(s.price)}</b><p>{s.name}<br />{s.size ? `${s.size[0].toUpperCase()}${s.size.slice(1)} is in` : s.note}</p></div></div>
          <p className="said me dark">{s.offer}</p>
          <p className="said">{naira(s.deal)} and it’s yours. {s.why}</p>
          <p className="said me dark">Oya, I’m taking it</p>

          <section className={`pay ${deliver ? '' : 'off'}`} aria-label="Your order">
            <p className="ln"><span>{s.name}{s.size && `, ${s.size}`}</span><span>{naira(s.deal)}</span></p>
            <div className="want">
              <div><h2>Deliver it to Yaba?</h2><p>{deliver ? 'Kunle brings it tomorrow morning' : 'No delivery. You collect it yourself'}</p></div>
              <button className="onoff" role="switch" aria-checked={deliver} aria-label="Deliver it to Yaba" disabled={paid} onClick={() => setDeliver(!deliver)}><i /></button>
            </div>
            {deliver ? (
              <div key="on">
                <div className="road" aria-hidden="true"><span><Icon name="bike" size={36} /></span></div>
                <p className="ln"><span>Delivery</span><span>{naira(D.price)}</span></p>
              </div>
            ) : (
              <fieldset className="spots" key="off" disabled={paid}>
                <legend>Where will you pick it up?</legend>
                {SPOTS.map((x) => <label key={x}><input type="radio" name="spot" checked={x === spot} onChange={() => setSpot(x)} /><span>{x}</span></label>)}
              </fieldset>
            )}
            <p className="all"><span>You pay once</span><b>{naira(shown)}</b></p>
            {paid
              ? <p className="done" role="status"><Icon name="tick" />Paid {naira(total)}</p>
              : <button className="btn" onClick={() => setPaid(true)}>Pay {naira(total)}</button>}
            <small>Card, bank transfer, USDT or USDC</small>
          </section>

          {paid && (
            <div className="after">
              <p className="said">{deliver ? 'Paid, thank you. Kunle brings it tomorrow morning.' : `Paid, thank you. It’s ready at ${spot} from 9 AM.`}</p>
              <Link className="again" href={`/shop/${DEMO_SHOP.slug}`}>Back to the shop</Link>
            </div>
          )}
          <div ref={end} />
        </div>
      </main>
    </div>
  );
}

'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { again, more, pay, practise, stage as ask } from '@/app/checkout/[key]/actions';
import { Icon } from '@/components/icons';
import { Tags } from '@/components/tags';
import type { Checkout, Choice } from '@/lib/checkout';
import { naira } from '@/lib/money';
import { lessMotion } from '@/lib/motion';
import { otherWays } from '@/lib/pay-text';
import './checkout.css';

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

/** Where a buyer chooses delivery or pickup, and pays once. It says only what they need to choose and to pay. */
export function CheckoutPage({ first, names }: { first: Checkout; names: string | null }) {
  const [c, setC] = useState(first);
  const [x, setX] = useState<Choice>(first.start);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState('');
  const [copied, setCopied] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const id = useId();
  const set = (more: Partial<Choice>) => { setX({ ...x, ...more }); setBad(''); };

  const canDeliver = c.zones.length > 0;
  const zone = x.deliver ? c.zones.find((z) => z.id === x.zone) : undefined;
  const price = zone ? (x.useChance && zone.low !== null ? zone.low : zone.price) : 0;
  const total = c.goods + price;
  const shown = useCount(total);
  const bank = c.ways?.bank ?? null;

  // The bank tells the shop, and this page hears it from the shop.
  useEffect(() => {
    if (c.stage !== 'pay') return;
    const t = setInterval(() => { void ask(c.key).then((s) => { if (s === 'paid' || s === 'over') setC((was) => ({ ...was, stage: s })); }, () => {}); }, 4000);
    return () => clearInterval(t);
  }, [c.stage, c.key]);
  useEffect(() => { if (c.stage !== first.stage) top.current?.scrollIntoView({ behavior: lessMotion() ? 'auto' : 'smooth' }); }, [c.stage, first.stage]);

  // More low prices are paid for beside this page, and it shows them as soon as the money is in.
  useEffect(() => {
    if (!adding) return;
    const t = setInterval(() => { void again(c.key).then((now) => { if (now && now.chances.left > 0) { setC(now); setX((was) => ({ ...was, useChance: true })); setAdding(null); } }, () => {}); }, 4000);
    return () => clearInterval(t);
  }, [adding, c.key]);
  const add = async () => {
    setBusy(true);
    setBad('');
    try {
      const r = await more(c.key);
      if ('error' in r) return setBad(r.error);
      if (r.url) return setAdding(r.url);
      const now = await again(c.key);
      if (now) setC(now);
      setX((was) => ({ ...was, useChance: true }));
    } catch {
      setBad('The network dropped. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const go = async () => {
    setBusy(true);
    setBad('');
    try {
      const r = await pay(c.key, x);
      if ('error' in r) return setBad(r.error);
      window.history.replaceState(null, '', `/checkout/${r.key}`);
      if (r.ways) setC({ ...c, key: r.key, stage: 'pay', total, ways: r.ways });
      else setC({ ...c, key: r.key, stage: await practise(r.key), total });
    } catch {
      setBad('The network dropped. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="checkout">
      <div className="in" ref={top}>
        <header><h1>{c.shop}</h1></header>
        <ul className="goods">
          {c.lines.map((l) => (
            <li key={l.name + l.size}>
              {l.photo ? <img src={l.photo} alt="" /> : <span className="none"><Icon name="box" size={30} /></span>}
              <div><b>{naira(l.price * l.quantity)}</b><p>{l.quantity > 1 && `${l.quantity} x `}{l.name}{l.size !== 'one' && `, size ${l.size}`}</p></div>
            </li>
          ))}
        </ul>

        {c.stage === 'choose' && (
          <form className="pay" onSubmit={(e) => { e.preventDefault(); void go(); }}>
            <fieldset disabled={busy}>
              {canDeliver && (
                <div className="want">
                  <h2 id={`${id}w`}>Deliver it to me</h2>
                  {c.pickups.length > 0 && <button type="button" className="onoff" role="switch" aria-checked={x.deliver} aria-labelledby={`${id}w`} onClick={() => set({ deliver: !x.deliver })}><i /></button>}
                </div>
              )}
              {x.deliver ? (
                <div className="part" key="on">
                  <label className="ask">Where to?
                    <select value={x.zone && x.place ? `${x.zone}|${x.place}` : ''} onChange={(e) => { const [z, place] = e.target.value.split('|'); set({ zone: z, place }); }}>
                      <option value="" disabled>Choose your area</option>
                      {c.zones.flatMap((z) => z.places.map((p) => ({ z: z.id, p }))).sort((a, b) => a.p.localeCompare(b.p)).map(({ z, p }) => <option key={z + p} value={`${z}|${p}`}>{p}</option>)}
                    </select>
                  </label>
                  <p className="hint">Not there? Send us your area in the chat.</p>
                  {zone && (
                    <>
                      <div className="road" aria-hidden="true" key={zone.id}><span><Icon name="bike" size={36} /></span></div>
                      <p className="ln"><span>Delivery{zone.takes && <em>{zone.takes}</em>}</span><span>{price < zone.price && <s>{naira(zone.price)}</s>} {naira(price)}</span></p>
                      {zone.low !== null && (
                        <label className="low"><Tags left={Math.min(c.chances.left, c.chances.of)} of={c.chances.of} /><span>Low price, {c.chances.left} left</span>
                          <input type="checkbox" checked={Boolean(x.useChance)} onChange={(e) => set({ useChance: e.target.checked })} /></label>
                      )}
                      {zone.more !== null && (adding
                        ? <a className="btn line add" href={adding} target="_blank" rel="noopener">Pay {naira(c.plan.price)}</a>
                        : <button type="button" className="btn line add" onClick={() => void add()}>{c.plan.adds} low prices for {naira(c.plan.price)}</button>)}
                      <label className="ask">Street and number<input value={x.address ?? ''} maxLength={200} autoComplete="street-address" placeholder="12 Aba Road, by the filling station" onChange={(e) => set({ address: e.target.value })} /></label>
                      <label className="ask">Who will receive it?<input value={x.receiver ?? ''} maxLength={60} placeholder="Leave empty if it is you" onChange={(e) => set({ receiver: e.target.value })} /></label>
                    </>
                  )}
                </div>
              ) : (
                <fieldset className="spots part" key="off">
                  <legend>Where will you pick it up?</legend>
                  {c.pickups.map((p) => <label key={p}><input type="radio" name="spot" checked={p === x.pickup} onChange={() => set({ pickup: p })} /><span>{p.replace(/^Pickup at /, '')}</span></label>)}
                </fieldset>
              )}
              <label className="ask">Phone number<input value={x.phone} inputMode="tel" maxLength={20} autoComplete="tel" placeholder="0803 000 1111" onChange={(e) => set({ phone: e.target.value })} /></label>
              <p className="all"><span>You pay once</span><b>{naira(shown)}</b></p>
              {bad && <p className="bad" role="alert">{bad}</p>}
              <button className="btn">{busy ? 'One moment' : `Pay ${naira(total)}`}</button>
              {names && <small>{names}</small>}
              {zone && <small>If it is refused at the door, the delivery money stays with the rider.</small>}
            </fieldset>
          </form>
        )}

        {c.stage === 'pay' && (
          <section className="pay" aria-label="Payment">
            {bank && (
              <div className="bank">
                <p>Transfer exactly</p><b>{naira(bank.amount ?? c.total)}</b>
                <p className="to">{bank.bank_name}<br /><strong>{bank.account_number}</strong><br />{bank.account_name}</p>
                <button type="button" className="btn" onClick={() => { void navigator.clipboard?.writeText(bank.account_number).then(() => setCopied(true), () => {}); }}>{copied ? 'Copied' : 'Copy the number'}{copied && <Icon name="tick" />}</button>
                {(bank.amount ?? c.total) > c.total && <small>With a {naira((bank.amount ?? c.total) - c.total)} bank charge</small>}
              </div>
            )}
            {c.ways?.url && <a className={`btn ${bank ? 'line' : ''}`} href={c.ways.url} target="_blank" rel="noopener">{otherWays(bank, c.total)}</a>}
            <p className="wait" role="status"><i />Waiting for your payment</p>
            <button type="button" className="again" onClick={() => setC({ ...c, stage: 'choose' })}>Change something</button>
          </section>
        )}

        {c.stage === 'paid' && <section className="pay end"><p className="done" role="status"><Icon name="tick" />Paid {naira(c.total)}</p><p>Thank you. The rest is in your chat.</p></section>}
        {c.stage === 'over' && <section className="pay end"><h2>This checkout has closed</h2><p>Write to us in the chat and we’ll open it again.</p></section>}
      </div>
    </main>
  );
}

'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import { lessMotion } from '@/lib/motion';

/** Text on the left, the thing it changes in the shop on the right. */
const ORDERS = [
  { say: 'How much did we make today?', reply: '₦202,500 from 9 orders. It is on its way to your bank today.' },
  { say: 'Size 42 don finish', reply: 'I don hide 42. Three people dey wait for am, I go tell them when e come back.' },
  { say: 'Refund Tunde, wrong size', reply: '₦21,000 back to Tunde. He has been told.' },
  { say: 'Kunle is not around. Use Sade, ₦2,000', reply: 'Sade it is. I will pay her from your sales.' },
  { say: 'Tell everybody new stock is in', reply: 'Sent to the 64 customers who asked to hear from you.' },
];

export function Owner() {
  const root = useRef<HTMLElement>(null);
  const [sent, setSent] = useState<number[]>([]);
  const [last, setLast] = useState(-1);
  const [touched, setTouched] = useState(false);
  const [seen, setSeen] = useState(false);

  const send = (i: number) => {
    setSent((s) => (s.includes(i) ? s : [...s, i]));
    setLast(i);
  };

  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.35 });
    watch.observe(root.current!);
    return () => watch.disconnect();
  }, []);

  /* Shows itself working until somebody takes over. */
  useEffect(() => {
    if (touched || !seen || last >= ORDERS.length - 1) return;
    if (lessMotion()) {
      setSent(ORDERS.map((_, i) => i));
      setLast(ORDERS.length - 1);
      return;
    }
    const id = setTimeout(() => send(last + 1), last < 0 ? 700 : 2900);
    return () => clearTimeout(id);
  }, [seen, last, touched]);

  const did = (i: number) => sent.includes(i);
  const tile = (i: number) => `tile ${did(i) ? 'done' : ''} ${last === i ? 'hot' : ''}`;

  return (
    <section className="owner" id="owner" ref={root}>
      <h2>Run it like you text a friend</h2>
      <div className="owner-row">
        <ul className="texts">
          {ORDERS.map((o, i) => (
            <li key={o.say} className={did(i) ? 'sent' : ''}>
              <button onClick={() => { setTouched(true); send(i); }} aria-expanded={last === i}>{o.say}</button>
              <div className={`reply ${last === i ? 'open' : ''}`} inert={last !== i}><p>{o.reply}</p></div>
            </li>
          ))}
        </ul>
        <div className="counter" aria-label="What changes in the shop">
          <div className={`${tile(0)} wide`}>
            <small>Sold today</small>
            <div className="reel big"><span>₦ - - -</span><span>₦202,500</span></div>
          </div>
          <div className={`${tile(1)} wide sizes`}>
            <small>White sneakers</small>
            <div>{[40, 41, 42, 43].map((s) => <b key={s} className={`big ${s === 42 ? 'out' : ''}`}>{s}</b>)}</div>
          </div>
          <div className={tile(2)}>
            <small>Tunde</small>
            <div className="reel big"><span>Paid</span><span>Refunded</span></div>
            <Icon name="back" size={30} />
          </div>
          <div className={tile(3)}>
            <small>Rider</small>
            <div className="reel big"><span>Kunle</span><span>Sade</span></div>
            <Icon name="bike" size={30} />
          </div>
          <div className={`${tile(4)} wide crowd`}>
            <small>Customers told</small>
            <div className="people">{Array.from({ length: 64 }, (_, i) => <i key={i} style={{ transitionDelay: `${i * 14}ms` }} />)}</div>
            <Icon name="horn" size={30} />
          </div>
        </div>
      </div>
    </section>
  );
}

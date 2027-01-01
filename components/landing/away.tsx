const ASKED: [string, string?][] = [['How much last?'], ['E still dey?'], ['Eló ni?', 'yo'], ['Ego ole?', 'ig'], ['Nawa ne?', 'ha'], ['You dey open?']];

/** One evening, told from both sides. The owner is on the left, the shop on the right. */
const EVENING: { at: string; you?: string; shop?: string; sum?: string }[] = [
  { at: '7:05 PM', you: 'You lock up and go.' },
  { at: '7:14 PM', shop: 'Tolu prices the slippers. Ahia stops at your last price.', sum: '₦18,500' },
  { at: '7:31 PM', shop: 'Tolu pays once, for the slippers and the delivery.', sum: '₦21,500' },
  { at: '8:20 PM', you: 'You’re beside her. Nobody is calling you to ask for prices.' },
  { at: '8:42 PM', shop: 'Somebody sends a fake alert for the tote. No money came, so it stays on your shelf.', sum: '₦25,000' },
  { at: '10:10 PM', you: 'She’s fine. You open Ahia and see what’s paid for, ready to pack.' },
];

export function Away() {
  const row = (hide: boolean) => <p aria-hidden={hide || undefined}>{[...ASKED, ...ASKED].map(([q, lang], i) => <span key={i} lang={lang} aria-hidden={i >= ASKED.length || undefined}>{q}</span>)}</p>;
  return (
    <>
      <div className="asked">{row(false)}{row(true)}</div>
      <section className="wrap away">
        <h2>Your mother calls. You have to go. <span className="soft-text">The buyers keep coming.</span></h2>
        <ol>
          {EVENING.map((e) => (
            <li key={e.at} className={e.you ? 'you' : 'shop'}>
              <span className="at">{e.at}</span>
              <p>{e.you ?? e.shop}</p>
              {e.sum && <b>{e.sum}</b>}
            </li>
          ))}
        </ol>
        <p className="key"><span>You</span><span>Your shop</span></p>
      </section>
    </>
  );
}

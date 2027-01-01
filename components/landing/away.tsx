import { naira } from '@/lib/money';
import { SAMPLE } from '@/lib/sample';

const ASKED: [string, string?][] = [['How much last?'], ['E still dey?'], ['Eló ni?', 'yo'], ['Ego ole?', 'ig'], ['Nawa ne?', 'ha'], ['You dey open?']];

/** One evening, told from both sides. */
const EVENING: { at: string; you?: string; shop?: string; sum?: string }[] = [
  { at: '7:05 PM', you: 'You lock up and go.' },
  { at: '7:14 PM', shop: 'Slippers, sold.', sum: naira(SAMPLE.slippers.deal) },
  { at: '8:20 PM', you: 'You’re beside her.' },
  { at: '8:42 PM', shop: 'Adire shirt, sold.', sum: naira(SAMPLE.adire.deal) },
  { at: '10:10 PM', you: 'She’s fine. So is your shop.' },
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
      </section>
    </>
  );
}

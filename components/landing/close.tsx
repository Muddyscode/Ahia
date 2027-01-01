import Link from 'next/link';
import { naira } from '@/lib/money';
import { SAMPLE } from '@/lib/sample';

export function Close() {
  return (
    <>
      <section className="close">
        <div className="wrap">
          <h2>Go and come. Your shop is open.</h2>
          <Link className="btn" href="/open">Open my shop</Link>
          <ul className="stall">
            {(['bag', 'adire', 'sneakers'] as const).map((k) => <li key={k}><img src={SAMPLE[k].photo} alt={SAMPLE[k].alt} loading="lazy" /><div className="price-card lands"><b>{naira(SAMPLE[k].price)}</b></div></li>)}
          </ul>
        </div>
      </section>
      <footer className="foot"><div className="wrap"><span>Ahia means market in Igbo.</span><span>Sample shop, sample figures.</span><Link href="/shop/ziva-wears">Visit a shop</Link></div></footer>
    </>
  );
}

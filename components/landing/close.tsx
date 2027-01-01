import Link from 'next/link';
import { naira } from '@/lib/money';
import { SAMPLE } from '@/lib/sample';

export function Close() {
  return (
    <>
      <section className="close">
        <div className="wrap">
          <h2>Bring your goods. Name your last price.</h2>
          <p className="lead">Ahia minds the shop: the pricing, the answering and the “are you home?” You mind the rest of your life.</p>
          <Link className="btn" href="/open">Open my shop</Link>
          <ul className="stall">
            {(['bag', 'adire', 'sneakers'] as const).map((k) => <li key={k}><img src={SAMPLE[k].photo} alt={SAMPLE[k].alt} loading="lazy" /><div className="price-card lands"><b>{naira(SAMPLE[k].price)}</b></div></li>)}
          </ul>
        </div>
      </section>
      <footer className="foot"><div className="wrap"><span>Ahia means market in Igbo.</span><span>Sample shop, sample figures.</span><Link href="/shop/ziva-wears">Visit a shop</Link><Link href="/shop/ziva-wears/chat">See a chat</Link></div></footer>
    </>
  );
}

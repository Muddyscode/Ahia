import Link from 'next/link';
import { Mark } from '@/components/icons';
import { naira } from '@/lib/money';
import { SAMPLE } from '@/lib/sample';

const s = SAMPLE.slippers;

export function Hero() {
  return (
    <header className="hero">
      <picture className="scene">
        <source media="(min-width: 900px)" srcSet="/img/market.webp" />
        <img src="/img/market-tall.webp" alt="A Nigerian night market after rain, one bulb burning in every stall" fetchPriority="high" />
      </picture>
      <div className="shade" />
      <div className="wrap nav">
        <Link className="logo" href="/"><Mark />Ahia</Link>
        <Link className="btn ghost small" href="/open">Sign in</Link>
      </div>
      <div className="wrap heroin">
        <div className="word">
          <h1>When you must go, your shop runs itself.</h1>
          <p className="lead">Ahia answers your buyers, closes the sale and collects the money. You get your time back.</p>
          <p className="go"><Link className="btn" href="/open">Open my shop</Link></p>
        </div>
        <div className="haggle">
          <div className="deal"><img src={s.photo} alt={s.alt} /><div className="price-card"><b>{naira(s.price)}</b><span>{s.name}</span></div></div>
          <p className="said">Abeg, how much for this slippers?</p>
          <p className="said me lamp">{naira(s.price)}. Your size dey.</p>
          <p className="said">{s.offer}</p>
          <p className="said me lamp">{naira(s.deal)} and it’s yours.</p>
        </div>
      </div>
    </header>
  );
}

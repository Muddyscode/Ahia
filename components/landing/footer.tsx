'use client';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { Icon } from '@/components/icons';
import { clamp, easeOut, lessMotion, mix, onScroll, seg } from '@/lib/motion';

const STEPS = [16, 32, 48, 66, 84, 100];

/** Frosted steps climb over the market, which drifts slower behind them. */
export function Footer() {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = root.current!;
    const picture = el.querySelector<HTMLElement>('.back img')!;
    const edge = el.querySelector<HTMLElement>('.edge')!;
    const steps = [...edge.children] as HTMLElement[];
    const word = el.querySelector<HTMLElement>('.word')!;
    const still = lessMotion();
    return onScroll(() => {
      const r = el.getBoundingClientRect();
      const through = clamp((innerHeight - r.top) / r.height);
      const climb = seg((innerHeight - edge.getBoundingClientRect().top) / innerHeight, 0, 0.7);
      picture.style.transform = `translateY(${mix(-9, 9, through)}%)`;
      steps.forEach((s, i) => s.style.setProperty('--q', still ? '1' : `${easeOut(seg(climb, i * 0.09, 0.5 + i * 0.09))}`));
      word.style.transform = `translateY(${(1 - easeOut(clamp(through * 2.2 - 1.1))) * 50}%)`;
    });
  }, []);

  return (
    <footer className="foot" ref={root}>
      <div className="back">
        <img src="/img/market.webp" alt="" loading="lazy" />
        <h2><span>Go to bed.</span> <span>It is handled.</span></h2>
      </div>
      <div className="frost">
        <div className="edge" aria-hidden="true">{STEPS.map((h) => <i key={h} style={{ '--h': h } as React.CSSProperties} />)}</div>
        <div className="frost-body">
          <div className="last">
            <Link className="btn" href="/open">Open your shop tonight <Icon name="arrow" /></Link>
            <nav aria-label="Footer">
              <a href="#how">How it works</a>
              <a href="#owner">Running your shop</a>
              <a href="#questions">Questions</a>
            </nav>
          </div>
          <p className="credit">Sneakers: Materials Variants Shoe by Shopify, recoloured. Sunglasses: Sunglasses Khronos. Both from the Khronos sample models, used under CC BY 4.0.</p>
          <div className="word" aria-hidden="true">Ahia</div>
        </div>
      </div>
    </footer>
  );
}

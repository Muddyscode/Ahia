'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon, Mark } from '@/components/icons';
import { TurningItem } from '@/components/turning-item';
import { GOODS } from '@/lib/goods';
import { easeInOut, easeOut, lessMotion, mix, onScroll, pinned, seg } from '@/lib/motion';
import type { Turntable } from '@/lib/turntable';

/** "How much?" the way buyers ask it: English, Pidgin, Yoruba, Igbo, Hausa. */
const ASKS = ['How much?', 'E still dey?', 'Eló ni?', 'Ego ole?', 'Nawa ne?'];
const STEPS = [14, 26, 40, 56, 74, 100];
const INTRO_MS = 2900;

export function Hero() {
  const root = useRef<HTMLElement>(null);
  const tables = useRef<{ shoe?: Turntable | null; phone?: Turntable | null }>({});
  const [ask, setAsk] = useState(-1);

  /* The mark is drawn, its doorway grows into the whole market. */
  useEffect(() => {
    const $ = <T extends Element>(s: string) => root.current!.querySelector<T>(s)!;
    const stage = $<HTMLElement>('.stage');
    const scene = $<HTMLElement>('.scene');
    const frame = $<HTMLElement>('.opening');
    const mark = $<HTMLElement>('.mark');
    const path = $<SVGPathElement>('.mark path');
    const nav = $<HTMLElement>('.nav');
    const bg = $<HTMLElement>('.bg');

    const draw = (t: number) => {
      const W = stage.clientWidth;
      const H = stage.clientHeight;
      const grow = easeInOut(seg(t, 0.4, 1));
      const w = mix(24, W, grow);
      const h = mix(22, H, grow);
      const x = (W - w) / 2;
      const y = (H - h) / 2 - (1 - grow) * 11;
      const gap = 14 * (1 - grow);
      path.style.clipPath = `inset(${(1 - easeInOut(seg(t, 0, 0.34))) * 100}% 0 0 0)`;
      mark.style.opacity = `${1 - seg(t, 0.5, 0.62)}`;
      mark.style.transform = `scale(${1 + grow * 3})`;
      scene.style.clipPath = t < 0.34 ? 'inset(50%)' : grow >= 1 ? 'none' : `inset(${y}px ${W - x - w}px ${H - y - h}px ${x}px)`;
      Object.assign(frame.style, {
        left: `${x - gap}px`,
        top: `${y - gap}px`,
        width: `${w + 2 * gap}px`,
        height: `${h + 2 * gap}px`,
        opacity: grow > 0 && grow < 1 ? '1' : '0',
      });
      nav.style.opacity = `${seg(t, 0.8, 1)}`;
      bg.style.scale = `${mix(1.4, 1, grow)}`;
    };

    let id = 0;
    let started = false;
    const begin = () => {
      if (!started) setAsk(0);
      started = true;
    };
    if (lessMotion() || scrollY > innerHeight * 0.3) {
      draw(1);
      begin();
    } else {
      const from = performance.now();
      const step = () => {
        const t = Math.min(1, (performance.now() - from) / INTRO_MS);
        draw(t);
        if (t > 0.86) begin();
        if (t < 1) id = requestAnimationFrame(step);
      };
      step();
    }
    return () => cancelAnimationFrame(id);
  }, []);

  /* The question changes language while people are still at the top. */
  const started = ask >= 0;
  useEffect(() => {
    if (!started || lessMotion()) return;
    const id = setInterval(() => {
      if (scrollY < innerHeight * 0.6) setAsk((a) => (a + 1) % ASKS.length);
    }, 2300);
    return () => clearInterval(id);
  }, [started]);

  /* Scrolling walks through the market while the promise goes past, then steps close the scene. */
  useEffect(() => {
    const el = root.current!;
    const stage = el.querySelector<HTMLElement>('.stage')!;
    const bg = el.querySelector<HTMLElement>('.bg')!;
    const copy = el.querySelector<HTMLElement>('.copy')!;
    const words = el.querySelector<HTMLElement>('.passing')!;
    const steps = [...el.querySelectorAll<HTMLElement>('.stage .edge i')];
    return onScroll(() => {
      const p = pinned(el, stage);
      const W = stage.clientWidth;
      bg.style.transform = `translate(-50%, -50%) scale(${1.03 + p * 0.38})`;
      copy.classList.toggle('off', p > 0.1);
      copy.inert = p > 0.1;
      words.style.transform = `translate(${mix(W * 1.04, -words.offsetWidth - W * 0.02, seg(p, 0.1, 0.93))}px, -52%)`;
      for (const k of ['shoe', 'phone'] as const) tables.current[k]?.turnTo((GOODS[k].still * Math.PI) / 4 + p * 11);
      steps.forEach((s, i) => {
        const late = (steps.length - 1 - i) * 0.03;
        s.style.setProperty('--q', `${easeOut(seg(p, 0.72 + late, 0.9 + late * 0.66))}`);
      });
    });
  }, []);

  return (
    <section className="hero" ref={root}>
      <div className="stage">
        <div className="scene">
          <img className="bg" src="/img/market.webp" alt="A market lane after dark, every stall lit by a warm bulb" fetchPriority="high" />
          <div className="shade" />
          <div className="copy">
            <h1 className="ask" aria-label="How much?">
              {ASKS.map((a, i) => (
                <span key={a} aria-hidden="true" className={i === ask ? 'now' : i === (ask + ASKS.length - 1) % ASKS.length && started ? 'was' : ''}>{a}</span>
              ))}
            </h1>
            <div className="low">
              <p className="lead">Every sale starts with that question. Ahia answers it in the chat, agrees a price you allow and takes the payment, day or night.</p>
              <div className="cta">
                <Link className="btn" href="/open">Open your shop <Icon name="arrow" /></Link>
                <Link className="btn glass" href="/shop/ziva-wears">Try the demo shop</Link>
              </div>
            </div>
          </div>
          <div className="passing" role="img" aria-label="Your shop is now a chat">
            <span>Your shop&nbsp;</span>
            <TurningItem goods="shoe" onReady={(t) => (tables.current.shoe = t)} />
            <span>&nbsp;is now&nbsp;</span>
            <TurningItem goods="phone" onReady={(t) => (tables.current.phone = t)} />
            <span>&nbsp;a chat</span>
          </div>
          <div className="edge" aria-hidden="true">{STEPS.map((h) => <i key={h} style={{ '--h': h } as React.CSSProperties} />)}</div>
        </div>
        <div className="opening" />
        <div className="mark"><Mark /></div>
        <header className="nav">
          <Link className="logo" href="/" aria-label="Ahia, home"><Mark />Ahia</Link>
          <nav>
            <a href="#how">How it works</a>
            <a href="#questions">Questions</a>
          </nav>
        </header>
      </div>
    </section>
  );
}

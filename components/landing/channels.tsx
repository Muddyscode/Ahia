'use client';
import { useEffect, useRef, useState } from 'react';
import { ChatPhone, useChat } from '@/components/chat-phone';
import { AppIcon, Icon, Mark } from '@/components/icons';
import { APP_NAMES, LANDING_CHATS } from '@/lib/chats';
import { easeInOut, easeOut, lessMotion, mix, onScroll, pinned, seg } from '@/lib/motion';

/** The words part and the phone arrives in the first stretch. After that each app gets an equal share. */
const ARRIVE = 0.24;
const HALF_TURN_MS = 420;

export function Channels() {
  const root = useRef<HTMLElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [arrived, setArrived] = useState(false);
  /** What the screen shows. It changes while the phone's back is to the viewer. */
  const [shown, setShown] = useState(0);
  const [turns, setTurns] = useState(0);
  const [lens, setLens] = useState({ x: 0, w: 0 });
  const [hint, setHint] = useState(false);

  const chat = LANDING_CHATS[shown];
  const play = useChat(chat, arrived && shown === active);

  useEffect(() => {
    const el = root.current!;
    const stage = el.querySelector<HTMLElement>('.stage')!;
    const title = el.querySelector<HTMLElement>('.title')!;
    const [top, bottom] = title.querySelectorAll<HTMLElement>('span');
    const body = el.querySelector<HTMLElement>('.phone-arrival')!;
    const side = el.querySelectorAll<HTMLElement>('.after');
    const still = lessMotion();
    return onScroll(() => {
      const p = pinned(el, stage);
      const come = still ? 1 : seg(p, 0, ARRIVE);

      // The title starts huge across the whole stage, opens for the phone, then settles in its place.
      const settle = easeInOut(seg(come, 0.35, 1));
      const W = stage.clientWidth;
      const H = stage.clientHeight;
      const big = Math.min((W * 0.92) / title.offsetWidth, (H * 0.62) / title.offsetHeight);
      const dx = W / 2 - (title.offsetLeft + title.offsetWidth / 2);
      const dy = H / 2 - (title.offsetTop + title.offsetHeight / 2);
      title.style.transform = `translate(${dx * (1 - settle)}px, ${dy * (1 - settle)}px) scale(${mix(big, 1, settle)})`;
      const part = Math.sin(Math.PI * seg(come, 0.1, 1)) * 0.18;
      top.style.transform = `translateX(${-part * 100}%)`;
      bottom.style.transform = `translateX(${part * 100}%)`;

      // The phone climbs in from below, spinning round to face you.
      const rise = easeOut(seg(come, 0.12, 1));
      body.style.transform = `translateY(${(1 - rise) * 115}svh) rotateY(${(1 - rise) * -540}deg) rotateZ(${(1 - rise) * 16}deg)`;
      side.forEach((s) => {
        s.style.opacity = `${seg(come, 0.8, 1)}`;
        s.style.transform = `translateY(${(1 - easeOut(seg(come, 0.8, 1))) * 40}px)`;
      });

      setArrived(come > 0.9);
      setActive(Math.min(LANDING_CHATS.length - 1, Math.floor(seg(p, ARRIVE, 1) * LANDING_CHATS.length)));
    });
  }, []);

  /* Each new app turns the phone round once. The chat is swapped halfway. */
  useEffect(() => {
    if (active === shown) return;
    if (lessMotion()) return setShown(active);
    setTurns((t) => t + (active > shown ? 1 : -1));
    const id = setTimeout(() => setShown(active), HALF_TURN_MS);
    return () => clearTimeout(id);
    // `shown` is left out on purpose: finishing one turn must not start another.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  useEffect(() => {
    const place = () => {
      const b = menu.current?.querySelectorAll('button')[active];
      if (b) setLens({ x: b.offsetLeft, w: b.offsetWidth });
    };
    place();
    const watch = new ResizeObserver(place);
    menu.current?.querySelectorAll('button').forEach((b) => watch.observe(b));
    return () => watch.disconnect();
  }, [active]);

  useEffect(() => {
    if (!hint) return;
    const id = setTimeout(() => setHint(false), 2400);
    return () => clearTimeout(id);
  }, [hint]);

  const goTo = (i: number) => {
    const el = root.current!;
    const travel = el.offsetHeight - el.querySelector<HTMLElement>('.stage')!.clientHeight;
    const p = ARRIVE + ((i + 0.4) / LANDING_CHATS.length) * (1 - ARRIVE);
    scrollTo({ top: el.getBoundingClientRect().top + scrollY + travel * p, behavior: lessMotion() ? 'auto' : 'smooth' });
  };

  return (
    <section className="channels" id="how" ref={root} data-app={LANDING_CHATS[active].app}>
      <div className="stage">
        <h2 className="title" aria-label="It answers where they ask"><span>It answers</span><span>where they ask</span></h2>
        <div className="after menu-wrap">
          <div className="menu" role="group" aria-label="Chat app" ref={menu}>
            {LANDING_CHATS.map((c, i) => (
              <button key={c.app} className={i === active ? 'on' : ''} aria-pressed={i === active} aria-label={APP_NAMES[c.app]} onClick={() => goTo(i)}>
                <AppIcon app={c.app} /><span>{APP_NAMES[c.app]}</span>
              </button>
            ))}
            <button className="soon" aria-label="One more is coming" onClick={() => setHint(true)}>?</button>
            <div className="lens" style={{ transform: `translateX(${lens.x}px)`, width: lens.w }} />
          </div>
          <p className={`hint ${hint ? 'on' : ''}`} role="status">{hint ? 'One more is coming. We are not saying.' : ''}</p>
        </div>
        <div className="after behind">
          <h3>Meanwhile, behind the counter</h3>
          <ul>
            {play.notes.map(([icon, text]) => <li key={text}><Icon name={icon} /><span>{text}</span></li>)}
          </ul>
        </div>
        <div className="phone-space">
          <div className="phone-arrival">
            <div className="phone-turn" style={{ transform: `rotateY(${turns * 360}deg)` }}>
              {[-6, -3, 0, 3, 6].map((z) => <i className="slab" key={z} style={{ transform: `translateZ(${z}px)` }} />)}
              <div className="face front"><ChatPhone chat={chat} play={play} /></div>
              <div className="face rear"><i className="lenses" /><Mark /></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icons';

export function FakeAlert() {
  const box = useRef<HTMLDivElement>(null);
  const [caught, setCaught] = useState(false);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => e.isIntersecting && setCaught(true), { threshold: 0.6 });
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, []);

  return (
    <section className="fake">
      <div>
        <h2>Fake alert? Not today.</h2>
        <p className="lead">A screenshot is not money. An order counts only when the payment itself is confirmed, so nothing leaves your shop on a promise.</p>
      </div>
      <div className={`alerts ${caught ? 'caught' : ''}`} ref={box}>
        <div className="alert claim">
          <b>Credit alert</b>₦21,000 from Emeka. “I have sent it, check.”
          <div className="stamp">Not paid</div>
        </div>
        <div className="alert real">
          <Icon name="tick" size={34} />
          <div><div className="big">₦21,000 confirmed</div>Now the rider can go.</div>
        </div>
      </div>
    </section>
  );
}

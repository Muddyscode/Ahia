'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * Which product in a row is "picked up". With a mouse it is the one under the pointer or in focus.
 * Phones have no mouse, so there it is the one nearest the middle of the screen.
 */
export function useNear(count: number) {
  const root = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(-1);

  useEffect(() => {
    const el = root.current;
    if (!el || !matchMedia('(hover: none)').matches) return;
    let frame = 0;
    const pick = () => {
      frame = 0;
      let best = -1;
      let bestGap = innerHeight * 0.42;
      el.querySelectorAll('.turn').forEach((t, i) => {
        const r = t.getBoundingClientRect();
        const gap = Math.hypot(r.left + r.width / 2 - innerWidth / 2, (r.top + r.height / 2 - innerHeight / 2) * 0.8);
        if (gap < bestGap) [best, bestGap] = [i, gap];
      });
      setNear(best);
    };
    const ask = () => (frame ||= requestAnimationFrame(pick));
    addEventListener('scroll', ask, { passive: true });
    el.addEventListener('scroll', ask, { passive: true });
    ask();
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('scroll', ask);
      el.removeEventListener('scroll', ask);
    };
  }, [count]);

  const handlers = (i: number) => ({
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === 'mouse' && setNear(i),
    onPointerLeave: (e: React.PointerEvent) => e.pointerType === 'mouse' && setNear(-1),
    onFocus: () => setNear(i),
    onBlur: () => setNear(-1),
  });
  return { root, near, handlers };
}

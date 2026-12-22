export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** How far p has travelled between a and b, from 0 to 1. */
export const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);
export const easeInOut = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2);

export const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Runs `draw` once per frame while the page scrolls or changes size. Returns a stop function. */
export function onScroll(draw: () => void) {
  let frame = 0;
  const ask = () => {
    if (!frame) frame = requestAnimationFrame(() => ((frame = 0), draw()));
  };
  addEventListener('scroll', ask, { passive: true });
  addEventListener('resize', ask);
  draw();
  return () => {
    cancelAnimationFrame(frame);
    removeEventListener('scroll', ask);
    removeEventListener('resize', ask);
  };
}

/** How far a tall section with a pinned stage has been scrolled through, from 0 to 1. */
export function pinned(section: HTMLElement, stage: HTMLElement) {
  const r = section.getBoundingClientRect();
  return clamp(-r.top / Math.max(1, r.height - stage.clientHeight));
}

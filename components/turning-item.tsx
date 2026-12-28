'use client';
import { useEffect, useRef } from 'react';
import { GOODS, stillOf, type GoodsKey } from '@/lib/goods';
import { lessMotion } from '@/lib/motion';
import { Turntable } from '@/lib/turntable';

type Props = {
  goods: GoodsKey;
  /** Spins slowly while true. */
  near?: boolean;
  /** Gives the parent the turntable, for motion tied to scrolling. */
  onReady?: (t: Turntable | null) => void;
};

/** A product people can turn round. Shows a still picture until the 3D model is ready. */
export function TurningItem({ goods, near = false, onReady }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const table = useRef<Turntable | null>(null);
  const ready = useRef(onReady);

  useEffect(() => {
    const t = new Turntable(box.current!, canvas.current!, goods, GOODS[goods].still);
    table.current = t;
    const tell = ready.current;
    tell?.(t);
    return () => {
      t.destroy();
      table.current = null;
      tell?.(null);
    };
  }, [goods]);

  useEffect(() => table.current?.spin(near && !lessMotion() ? 0.85 : 0), [near]);

  return (
    <div className="turn" ref={box}>
      <img src={stillOf(goods)} alt={GOODS[goods].name} draggable={false} />
      <canvas ref={canvas} width={640} height={640} aria-hidden="true" />
    </div>
  );
}

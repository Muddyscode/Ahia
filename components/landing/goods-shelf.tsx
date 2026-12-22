'use client';
import Link from 'next/link';
import { Icon } from '@/components/icons';
import { TurningItem } from '@/components/turning-item';
import { GOODS, GOODS_KEYS } from '@/lib/goods';
import { useNear } from '@/lib/use-near';

const BLOCKS = [[120, '#C63A2F'], [190, '#A81F18'], [260, '#86170F'], [330, '#5E0E0B']] as const;

export function GoodsShelf() {
  const { root, near, handlers } = useNear(GOODS_KEYS.length);
  return (
    <section className="goods">
      <div className="goods-head">
        <div>
          <h2>Pick it up. Turn it round.</h2>
          <p className="lead">You also get a storefront in your own colour, with one link to share. Goods come closer when people reach for them.</p>
        </div>
        <Link className="btn" href="/shop/ziva-wears">Walk into one <Icon name="arrow" /></Link>
      </div>
      <div className="shelf" ref={root}>
        {GOODS_KEYS.map((k, i) => (
          <div key={k} className={`item ${near === i ? 'near' : ''}`} tabIndex={0} style={{ '--bh': `${BLOCKS[i][0]}px`, '--b': BLOCKS[i][1] } as React.CSSProperties} {...handlers(i)}>
            <TurningItem goods={k} near={near === i} />
            <div className="plate" />
            <div className="block"><b>{GOODS[k].name}</b><div className="price">{GOODS[k].price}</div></div>
          </div>
        ))}
      </div>
    </section>
  );
}

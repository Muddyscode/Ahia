import { Tags } from '@/components/tags';
import { naira } from '@/lib/money';
import { SAMPLE_DELIVERY as d } from '@/lib/sample';

export function Rider() {
  return (
    <section className="wrap" id="rider">
      <div className="rider">
        <div><h2>Nobody rides for nothing.</h2><p className="lead">Goods and delivery are paid together, once, before your rider is called. Then the buyer says “I’m home” before the bike moves.</p></div>
        <ol>
          <li><h3>One tap adds delivery</h3><p>The price joins the total. Tap it off and the buyer picks where to collect.</p></li>
          <li><h3>The rider’s lowest price, {d.times} times a month</h3><p>{naira(d.low)} in place of {naira(d.full)}. After that, the full price or a subscription.</p><Tags left={2} /></li>
          <li><h3>“Are you home?”</h3><p>If they don’t answer, the order waits and the rider stays.</p></li>
        </ol>
      </div>
    </section>
  );
}

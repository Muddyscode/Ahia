import { Icon } from '@/components/icons';
import { DashPage } from '@/components/dash/page';
import { Switch } from '@/components/dash/parts';
import { TEST_MODE } from '@/lib/env';
import { naira } from '@/lib/money';
import { myShop } from '@/lib/my-shop';
import { today } from '@/lib/shop-data';
import { flip } from '../actions';

export default async function MoneyPage() {
  const shop = await myShop();
  const s = await today(shop.id);
  const held = shop.hold_money || shop.ahia_holds_money;
  const courier = shop.ahia_pays_courier ? s.courier : 0;
  return (
    <DashPage title="Money" sub="Every naira, and where it went.">
      <div className="cols">
        <section className="card c5">
          <h2>{held ? 'Yours when the goods arrive' : 'Yours today'}</h2>
          <div className="sum">{naira(s.sold - s.fee - s.charge - courier)}</div>
          {TEST_MODE && <p className="muted">From pretend sales. No real money moves.</p>}
          <div style={{ marginTop: 18 }}>
            <div className="pair"><span>Sold today</span><span>{naira(s.sold)}</span></div>
            <div className="pair"><span>Ahia, 2% of the goods</span><span>{naira(s.fee)}</span></div>
            <div className="pair"><span>Payment charge</span><span>{naira(s.charge)}</span></div>
            {courier > 0 && <div className="pair"><span>To your couriers</span><span>{naira(courier)}</span></div>}
            <div className="pair total"><span>Yours</span><span>{naira(s.sold - s.fee - s.charge - courier)}</span></div>
          </div>
        </section>
        <div className="c7 stack">
          <section className="card">
            <div className="between"><h2 style={{ margin: 0 }}>Hold my money until delivery</h2>{shop.ahia_holds_money ? <span className="tag k">Set by Ahia</span> : <Switch on={shop.hold_money} which="hold" label="Hold my money until delivery" action={flip} />}</div>
            <p className="muted" style={{ marginTop: 10 }}>{held ? 'On. Buyers see that their money waits until the goods arrive.' : 'Off. You are paid the same day. Turn it on and buyers see that their money waits until the goods arrive, which helps new buyers trust you.'}</p>
          </section>
          <section className="card">
            <h2>Your account</h2>
            <div className="row"><Icon name="money" /><span className="grow"><b>{shop.bank_name}, ends {shop.bank_number.slice(-4)}</b><span className="muted">{shop.bank_holder}</span></span></div>
          </section>
        </div>
      </div>
    </DashPage>
  );
}

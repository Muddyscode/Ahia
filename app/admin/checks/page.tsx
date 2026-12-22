import Link from 'next/link';
import { Title } from '@/components/admin/parts';
import { Empty } from '@/components/dash/parts';
import { allShops, requireAdmin } from '@/lib/admin';
import { changeShop } from '../actions';

export default async function Checks() {
  await requireAdmin();
  const waiting = (await allShops()).filter((s) => !s.checked_at).sort((a, b) => +a.opened_at! - +b.opened_at!);
  return (
    <>
      <Title sub="The name on the bank account must be the owner’s.">Who is opening?</Title>
      <div className="cols">
        {waiting.map((s) => (
          <section className="card" key={s.id}>
            <h2>{s.name}</h2>
            <div className="pair"><span>Name on bank account</span><b>{s.bank_holder}</b></div>
            <div className="pair"><span>Bank</span><span>{s.bank_name}, ends {s.bank_number.slice(-4)}</span></div>
            <div className="pair"><span>Phone</span><span>{s.phone}</span></div>
            <div className="pair"><span>Selling</span><span>{s.sells.join(', ')}</span></div>
            <form action={changeShop} className="acts" style={{ marginTop: 16 }}>
              <input type="hidden" name="id" value={s.id} /><input type="hidden" name="which" value="check" />
              <button className="btn">They check out</button><Link className="btn soft" href={`/admin/shops/${s.id}`}>Look closer</Link>
            </form>
          </section>
        ))}
      </div>
      {!waiting.length && <section className="card"><Empty>Nobody is waiting.</Empty></section>}
    </>
  );
}

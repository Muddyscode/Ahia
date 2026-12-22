import { ShopLine, Title } from '@/components/admin/parts';
import { Empty } from '@/components/dash/parts';
import { allShops, requireAdmin } from '@/lib/admin';

export default async function Shops({ searchParams }: { searchParams: Promise<{ find?: string }> }) {
  await requireAdmin();
  const find = String((await searchParams).find ?? '').trim();
  const shops = await allShops();
  const shown = shops.filter((s) => `${s.name} ${s.place} ${s.phone}`.toLowerCase().includes(find.toLowerCase()));
  return (
    <>
      <Title sub={`${shops.length} open. Money is for the last 7 days.`}>Shops</Title>
      <section className="card">
        <form className="field">Find a shop<input name="find" type="search" defaultValue={find} aria-label="Find a shop" placeholder="Name, place or phone number" /></form>
        <div className="rows" style={{ marginTop: 14 }}>{shown.map((s) => <ShopLine key={s.id} shop={s} />)}</div>
        {!shown.length && <Empty>{find ? `No shop matches “${find}”.` : 'No shop has opened yet.'}</Empty>}
      </section>
    </>
  );
}

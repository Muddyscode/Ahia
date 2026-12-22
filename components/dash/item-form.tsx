import { Form, PhotoInput } from '@/components/ui/form';
import { saveStockItem } from '@/app/dashboard/actions';
import { naira } from '@/lib/money';
import type { ItemRow } from '@/lib/shop-data';

export function ItemForm({ item }: { item?: ItemRow }) {
  const plain = !item || (item.sizes.length === 1 && item.sizes[0].size === 'one');
  return (
    <Form action={saveStockItem}>
      <div className="cols">
        {item && <input type="hidden" name="id" value={item.id} />}
        <div className="c5 item-photo"><PhotoInput current={item?.photo} /></div>
        <section className="card c7 stack">
          <label className="field">Name<input name="name" defaultValue={item?.name} maxLength={80} placeholder="White sneakers" /></label>
          <div className="two">
            <label className="field">Price<input name="price" inputMode="decimal" defaultValue={item && naira(item.price)} placeholder="₦20,000" /></label>
            <label className="field">Lowest you accept<input name="lowest" inputMode="decimal" defaultValue={item && naira(item.lowest)} placeholder="₦18,500" /></label>
          </div>
          <p className="muted">Buyers never see the lowest price, and Ahia never goes below it.</p>
          <label className="field">Sizes and how many<input name="sizes" defaultValue={plain ? '' : item.sizes.map((s) => `${s.size}:${s.left}`).join(', ')} placeholder="40:2, 41:1, 43:3" autoCapitalize="off" /></label>
          <label className="field">No sizes? How many do you have?<input name="count" inputMode="numeric" defaultValue={item && plain ? item.sizes[0]?.left ?? 0 : ''} placeholder="5" /></label>
          <label className="field">What should Ahia know about it?<textarea name="about" rows={3} maxLength={600} defaultValue={item?.about} placeholder="Leather upper, true to size, comes in a box." /></label>
          <button className="btn">{item ? 'Save' : 'Add to my shop'}</button>
        </section>
      </div>
    </Form>
  );
}

import { notFound } from 'next/navigation';
import { DashPage } from '@/components/dash/page';
import { ItemForm } from '@/components/dash/item-form';
import { Form, Sure } from '@/components/ui/form';
import { myShop } from '@/lib/my-shop';
import { itemsOf, leftOf } from '@/lib/shop-data';
import { removeItem } from '../../actions';

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const shop = await myShop();
  const { id } = await params;
  if (id === 'new') return <DashPage title="Something new" sub="A photo and a price is enough to start."><ItemForm /></DashPage>;
  const [item] = /^[0-9a-f-]{36}$/.test(id) ? await itemsOf(shop.id, id) : [];
  if (!item) notFound();
  return (
    <DashPage title={item.name} sub={leftOf(item) ? `${leftOf(item)} left.` : 'Finished.'}>
      <ItemForm item={item} />
      <Form action={removeItem}>
        <input type="hidden" name="id" value={item.id} />
        <div><Sure className="btn soft" ask="Yes, take it off my shop">Remove this item</Sure></div>
      </Form>
    </DashPage>
  );
}

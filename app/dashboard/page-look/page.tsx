import { DashPage } from '@/components/dash/page';
import { LookForm } from '@/components/dash/look-form';
import { myShop } from '@/lib/my-shop';
import { itemsOf } from '@/lib/shop-data';

export default async function LookPage() {
  const { id, slug, name, line, colour } = await myShop();
  const photo = (await itemsOf(id)).find((i) => i.photo)?.photo ?? null;
  return <DashPage title="Your shop page" sub="Pick a colour. The page follows."><LookForm shop={{ slug, name, line, colour }} photo={photo} /></DashPage>;
}

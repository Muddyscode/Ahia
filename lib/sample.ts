/** The sample shop on the landing page, the demo shop and the sample chat. Nothing here belongs to a real shop. */
export const SAMPLE = {
  slippers: { name: 'Crossed leather slippers', short: 'slippers', price: 22000, deal: 18500, offer: '₦18k last', size: '43', note: 'Sizes 40 to 45', why: 'Leather inside and out, and the sole is stitched, not gummed.', photo: '/img/goods/slippers.webp', alt: 'Dark brown crossed leather slippers on a wooden stool' },
  adire: { name: 'Adire shirt, hand dyed', short: 'adire shirt', price: 16000, deal: 14500, offer: '₦13k last', size: 'medium', note: 'Medium and large', why: 'It’s dyed by hand, so no two come out the same.', photo: '/img/goods/adire.webp', alt: 'Indigo adire shirt on a hanger, against a painted yellow wall' },
  bag: { name: 'Woven tote', short: 'woven tote', price: 25000, deal: 23000, offer: '₦20k last', size: '', note: '1 left', why: 'It’s the last one, and the handles are double stitched.', photo: '/img/goods/bag.webp', alt: 'Blue and cream striped woven tote' },
  sneakers: { name: 'White sneakers', short: 'white sneakers', price: 28000, deal: 26000, offer: '₦24k last', size: '43', note: 'Gum sole', why: 'They’re new in the box, with a spare pair of laces.', photo: '/img/goods/sneakers.webp', alt: 'White sneakers with a gum sole' },
} as const;
export type SampleKey = keyof typeof SAMPLE;
export const SAMPLE_KEYS = Object.keys(SAMPLE) as SampleKey[];
export const isSample = (k: string | undefined): k is SampleKey => k !== undefined && Object.hasOwn(SAMPLE, k);

/** Michael's rule: what the rider asks, and the lowest the rider takes, which a buyer gets 3 times a month. */
export const SAMPLE_DELIVERY = { full: 4000, low: 3000, times: 3, startsOn: true };

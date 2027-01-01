/** The six colours a seller may pick. White text stays readable on every one of them. */
export const COLOURS = {
  red: { name: 'Red', main: '#A23C2A', deep: '#3A130D' },
  blue: { name: 'Blue', main: '#1D4DB8', deep: '#0C2563' },
  pine: { name: 'Pine', main: '#0F4A38', deep: '#082B20' },
  wine: { name: 'Wine', main: '#8E1F4F', deep: '#4B0D29' },
  ochre: { name: 'Ochre', main: '#8C5A00', deep: '#4E3200' },
  ink: { name: 'Graphite', main: '#3A3D44', deep: '#17181B' },
} as const;
export type Colour = keyof typeof COLOURS;

export type Shop = { slug: string; name: string; line: string; colour: Colour };
export const DEMO_SHOP: Shop = { slug: 'ziva-wears', name: 'Ziva Wears', line: 'Slippers, adire and bags from Surulere. Ask for anything, any hour.', colour: 'red' };

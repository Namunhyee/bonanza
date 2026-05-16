export type BeanId =
  | 'coffee'
  | 'wax'
  | 'blue'
  | 'chili'
  | 'stink'
  | 'green'
  | 'soy'
  | 'blackeyed'
  | 'red'
  | 'garden'
  | 'cocoa';

/**
 * priceCard entries are [cardsNeeded, coinsAwarded] tuples, sorted ascending by cardsNeeded.
 * Most beans follow the standard 1/2/3/4-coin progression, but garden and cocoa skip
 * the 1-coin tier and start at 2 coins.
 */
export type BeanDef = {
  id: BeanId;
  name: string;
  count: number;
  priceCard: Array<[number, number]>;
};

export const BEANS: BeanDef[] = [
  { id: 'coffee',    name: '커피콩',   count: 24, priceCard: [[4, 1], [7, 2], [10, 3], [12, 4]] },
  { id: 'wax',       name: '왁스콩',   count: 22, priceCard: [[4, 1], [7, 2], [9, 3],  [11, 4]] },
  { id: 'blue',      name: '푸르대콩', count: 20, priceCard: [[4, 1], [6, 2], [8, 3],  [10, 4]] },
  { id: 'chili',     name: '칠리콩',   count: 18, priceCard: [[3, 1], [6, 2], [8, 3],  [9, 4]] },
  { id: 'stink',     name: '메주콩',   count: 16, priceCard: [[3, 1], [5, 2], [7, 3],  [8, 4]] },
  { id: 'green',     name: '완두콩',   count: 14, priceCard: [[3, 1], [5, 2], [6, 3],  [7, 4]] },
  { id: 'soy',       name: '대두',     count: 12, priceCard: [[2, 1], [4, 2], [6, 3],  [7, 4]] },
  { id: 'blackeyed', name: '동부',     count: 10, priceCard: [[2, 1], [4, 2], [5, 3],  [6, 4]] },
  { id: 'red',       name: '팥',       count: 8,  priceCard: [[2, 1], [3, 2], [4, 3],  [5, 4]] },
  { id: 'garden',    name: '강낭콩',   count: 6,  priceCard: [[2, 2], [3, 3]] },
  { id: 'cocoa',     name: '카카오',   count: 4,  priceCard: [[2, 2], [3, 3], [4, 4]] },
];

export const BEAN_BY_ID: Record<BeanId, BeanDef> = BEANS.reduce(
  (acc, b) => {
    acc[b.id] = b;
    return acc;
  },
  {} as Record<BeanId, BeanDef>,
);

export const ALL_BEAN_IDS: BeanId[] = BEANS.map((b) => b.id);

export function beanName(id: BeanId): string {
  return BEAN_BY_ID[id].name;
}

export function coinsForHarvest(bean: BeanId, count: number): number {
  if (count <= 0) return 0;
  let coins = 0;
  for (const [needed, awarded] of BEAN_BY_ID[bean].priceCard) {
    if (count >= needed) coins = awarded;
  }
  return coins;
}

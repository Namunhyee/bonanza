import { BEAN_BY_ID, BEANS, coinsForHarvest, type BeanId } from '../game/beans';
import { excludedBeansFor } from '../game/rules';
import type { FieldState } from '../game/types';
import type { PlayerView } from '../game/view';

export type RemainingMap = Record<BeanId, number>;

export type RemainingInfo = {
  /** Hidden count per bean (= total - everything visible in the view). */
  remaining: RemainingMap;
  /** Total hidden cards across deck/discard/others' hands+pending/coin piles. */
  hiddenPool: number;
};

export const EMPTY_FIELD_VALUE = 1.5;

/** Build a per-bean "hidden count" map from a PlayerView (no peeking allowed). */
export function remainingByBean(view: PlayerView): RemainingInfo {
  const remaining: RemainingMap = {} as RemainingMap;
  const excluded = new Set(excludedBeansFor(view.variant));
  for (const def of BEANS) remaining[def.id] = excluded.has(def.id) ? 0 : def.count;

  for (const c of view.revealed) remaining[c] = Math.max(0, remaining[c] - 1);
  for (const p of view.players) {
    for (const f of p.fields) {
      if (f.bean !== null && f.count > 0) {
        remaining[f.bean] = Math.max(0, remaining[f.bean] - f.count);
      }
    }
    if (p.hand) for (const c of p.hand) remaining[c] = Math.max(0, remaining[c] - 1);
    if (p.pendingPlant) for (const c of p.pendingPlant) remaining[c] = Math.max(0, remaining[c] - 1);
  }

  let hidden = view.deckSize + view.discardSize;
  for (const p of view.players) {
    hidden += p.coins;
    if (p.seat === view.selfSeat) continue;
    hidden += p.handCount + p.pendingPlantCount;
  }
  return { remaining, hiddenPool: hidden };
}

/** Market value of a single card of `bean`, weighted by scarcity. */
export function beanMarketValue(bean: BeanId, info: RemainingInfo): number {
  const def = BEAN_BY_ID[bean];
  const avgCoins = def.priceCard.reduce((s, [, c]) => s + c, 0) / def.priceCard.length;
  const remaining = info.remaining[bean] ?? 0;
  const scarcity = 1 + 0.3 * (1 - remaining / def.count);
  return avgCoins * scarcity;
}

/** Expected coin value of a field, considering the chance of reaching the next price tier. */
export function fieldValue(field: FieldState, info: RemainingInfo): number {
  if (field.bean === null || field.count === 0) return EMPTY_FIELD_VALUE;
  const bean = field.bean;
  const def = BEAN_BY_ID[bean];
  const current = coinsForHarvest(bean, field.count);
  let nextTier: [number, number] | null = null;
  for (const [need, coins] of def.priceCard) {
    if (need > field.count) {
      nextTier = [need, coins];
      break;
    }
  }
  if (!nextTier) return current;
  const cardsNeeded = nextTier[0] - field.count;
  const extraCoins = nextTier[1] - current;
  const pPerDraw = info.hiddenPool > 0 ? info.remaining[bean] / info.hiddenPool : 0;
  // Rough chance to fill `cardsNeeded` slots over ~6 future draws/trades.
  const opportunities = 6;
  const pAtLeastOne = 1 - Math.pow(1 - pPerDraw, opportunities);
  const fillProb = Math.pow(pAtLeastOne, cardsNeeded);
  return current + extraCoins * fillProb;
}

/** Best plant choice for `card` against `fields`. Counts forced harvest gain when slot mismatches. */
export function bestPlantGain(
  card: BeanId,
  fields: FieldState[],
  info: RemainingInfo,
): { fieldIdx: number; gain: number } {
  let best = { fieldIdx: 0, gain: -Infinity };
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    const before = fieldValue(f, info);
    let after: number;
    let harvestCoins = 0;
    if (f.bean === null || f.count === 0) {
      after = fieldValue({ bean: card, count: 1 }, info);
    } else if (f.bean === card) {
      after = fieldValue({ bean: card, count: f.count + 1 }, info);
    } else {
      // Forced harvest of current field, replant new
      harvestCoins = coinsForHarvest(f.bean, f.count);
      after = fieldValue({ bean: card, count: 1 }, info);
    }
    const gain = after + harvestCoins - before;
    if (gain > best.gain) best = { fieldIdx: i, gain };
  }
  return best;
}

/** Greedy plant simulation. Returns total EV gained from planting all `cards` into copies of `fields`. */
export function plantSequenceGain(
  cards: BeanId[],
  fields: FieldState[],
  info: RemainingInfo,
): number {
  if (cards.length === 0) return 0;
  const copy = fields.map((f) => ({ ...f }));
  let total = 0;
  for (const c of cards) {
    const { fieldIdx, gain } = bestPlantGain(c, copy, info);
    total += gain;
    const f = copy[fieldIdx];
    if (f.bean === null || f.count === 0 || f.bean !== c) {
      copy[fieldIdx] = { bean: c, count: 1 };
    } else {
      f.count++;
    }
  }
  return total;
}

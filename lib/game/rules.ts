import type { BeanId } from './beans';
import { coinsForHarvest } from './beans';
import type { GameState, PlayerState, Variant } from './types';

/** Beans removed from the deck for a given player count (per PDF p7). */
export function excludedBeansFor(variant: Variant): BeanId[] {
  if (variant === '3p') return ['cocoa'];
  return [];
}

/** Starting hand size per variant. PDF: 3-5인 5장씩. */
export function startingHandSize(variant: Variant): number {
  return 5;
}

/** Maximum number of full deck cycles before game ends. */
export function deckCyclesUntilEnd(variant: Variant): number {
  return variant === '3p' ? 2 : 3;
}

/** Number of bean fields each player starts with. */
export function startingFieldCount(variant: Variant): number {
  return variant === '3p' ? 3 : 2;
}

/** Whether a player may purchase a 3rd field during play (variant rule). */
export function canBuyThirdField(variant: Variant): boolean {
  return variant !== '3p';
}

export const THIRD_FIELD_COST = 3;

/**
 * Check whether the field at `fieldIdx` may be harvested.
 * A field with only 1 card may be harvested only when ALL fields have ≤ 1 card.
 */
export function canHarvest(
  playerOrFields: PlayerState | { fields: PlayerState['fields'] },
  fieldIdx: number,
): boolean {
  const fields = playerOrFields.fields;
  const f = fields[fieldIdx];
  if (!f || f.bean === null || f.count === 0) return false;
  if (f.count >= 2) return true;
  return fields.every((other) => other.count <= 1);
}

/** Harvest a field: returns {coins, discardCards, remainingCards}. Empty after. */
export function harvestField(
  player: PlayerState,
  fieldIdx: number,
): { bean: BeanId; coinsGained: number; toCoins: number; toDiscard: number } | null {
  const f = player.fields[fieldIdx];
  if (!f || f.bean === null || f.count === 0) return null;
  const coins = coinsForHarvest(f.bean, f.count);
  // coins cards become coin pile, the rest go to discard
  const toCoins = coins;
  const toDiscard = f.count - coins;
  return { bean: f.bean, coinsGained: coins, toCoins, toDiscard };
}

/** Find an empty field index, or null if none. */
export function findEmptyField(player: PlayerState): number | null {
  for (let i = 0; i < player.fields.length; i++) {
    if (player.fields[i].bean === null || player.fields[i].count === 0) return i;
  }
  return null;
}

/** Find a field already growing `bean`, or null if none. */
export function findFieldForBean(player: PlayerState, bean: BeanId): number | null {
  for (let i = 0; i < player.fields.length; i++) {
    if (player.fields[i].bean === bean && player.fields[i].count > 0) return i;
  }
  return null;
}

/** True iff the deck cycle limit has been reached. */
export function shouldEndGame(state: GameState): boolean {
  return state.deckCyclesUsed >= deckCyclesUntilEnd(state.variant);
}

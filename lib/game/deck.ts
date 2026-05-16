import { BEANS, type BeanId } from './beans';
import type { CardId } from './types';

/** Deterministic xorshift32. Returns next [value, nextSeed]. */
export function rngNext(seed: number): [number, number] {
  let x = seed | 0;
  if (x === 0) x = 0x9e3779b9 | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return [(x >>> 0) / 0xffffffff, x | 0];
}

/** Build the full 154-card deck, optionally excluding bean ids (variant-specific). */
export function buildFullDeck(exclude: BeanId[] = []): CardId[] {
  const banned = new Set(exclude);
  const cards: CardId[] = [];
  for (const def of BEANS) {
    if (banned.has(def.id)) continue;
    for (let i = 0; i < def.count; i++) cards.push(def.id);
  }
  return cards;
}

/** Fisher-Yates shuffle using xorshift seed. Returns shuffled copy and updated seed. */
export function shuffle<T>(arr: T[], seed: number): { out: T[]; seed: number } {
  const out = arr.slice();
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    const [r, ns] = rngNext(s);
    s = ns;
    const j = Math.floor(r * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return { out, seed: s };
}

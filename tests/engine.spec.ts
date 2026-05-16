import { describe, expect, it } from 'vitest';
import {
  apply,
  BEANS,
  BEAN_BY_ID,
  buildFullDeck,
  coinsForHarvest,
  excludedBeansFor,
  GameError,
  init,
  viewFor,
} from '@/lib/game/engine';
import type { GameState } from '@/lib/game/engine';

const PLAYERS3 = [
  { id: 'a', nickname: '철호' },
  { id: 'b', nickname: '민수' },
  { id: 'c', nickname: '소희' },
];
const PLAYERS4 = [...PLAYERS3, { id: 'd', nickname: '지우' }];
const PLAYERS5 = [...PLAYERS4, { id: 'e', nickname: '하늘' }];

describe('beans: card counts and prices', () => {
  it('total card count is 154 including cocoa', () => {
    const total = BEANS.reduce((s, b) => s + b.count, 0);
    expect(total).toBe(154);
  });

  it('excludes cocoa in 3p (150 cards)', () => {
    const deck = buildFullDeck(excludedBeansFor('3p'));
    expect(deck.length).toBe(150);
    expect(deck.includes('cocoa')).toBe(false);
  });

  it('uses all beans in 4-5p (154 cards)', () => {
    expect(buildFullDeck(excludedBeansFor('4-5p')).length).toBe(154);
  });

  it('PDF example 1: stink bean harvest values', () => {
    // 1-2 → 0, 3-4 → 1, 5-6 → 2, 7 → 3, 8+ → 4
    expect(coinsForHarvest('stink', 1)).toBe(0);
    expect(coinsForHarvest('stink', 2)).toBe(0);
    expect(coinsForHarvest('stink', 3)).toBe(1);
    expect(coinsForHarvest('stink', 4)).toBe(1);
    expect(coinsForHarvest('stink', 5)).toBe(2);
    expect(coinsForHarvest('stink', 6)).toBe(2);
    expect(coinsForHarvest('stink', 7)).toBe(3);
    expect(coinsForHarvest('stink', 8)).toBe(4);
    expect(coinsForHarvest('stink', 20)).toBe(4);
  });

  it('PDF example 5/6: chili harvest at 2 → 0, at 3 → 1', () => {
    expect(coinsForHarvest('chili', 2)).toBe(0);
    expect(coinsForHarvest('chili', 3)).toBe(1);
  });

  it('garden bean: 1→0, 2→2, 3→3 (no 1-coin tier)', () => {
    expect(coinsForHarvest('garden', 1)).toBe(0);
    expect(coinsForHarvest('garden', 2)).toBe(2);
    expect(coinsForHarvest('garden', 3)).toBe(3);
  });

  it('cocoa: 1→0, 2→2, 3→3, 4→4', () => {
    expect(coinsForHarvest('cocoa', 1)).toBe(0);
    expect(coinsForHarvest('cocoa', 2)).toBe(2);
    expect(coinsForHarvest('cocoa', 3)).toBe(3);
    expect(coinsForHarvest('cocoa', 4)).toBe(4);
  });
});

describe('init: variant rules', () => {
  it('3p: each player gets 3 fields and 5 cards, cocoa excluded', () => {
    const s = init({ variant: '3p', players: PLAYERS3, seed: 1 });
    expect(s.players.length).toBe(3);
    for (const p of s.players) {
      expect(p.fields.length).toBe(3);
      expect(p.hand.length).toBe(5);
      expect(p.thirdFieldBought).toBe(true);
    }
    // 150 deck - 15 dealt = 135 remaining
    expect(s.deck.length).toBe(150 - 15);
    expect(s.deck.includes('cocoa')).toBe(false);
    expect(s.phase).toBe('PLANT_1');
    expect(s.turnSeat).toBe(0);
  });

  it('4p: each player gets 2 fields and 5 cards', () => {
    const s = init({ variant: '4-5p', players: PLAYERS4, seed: 2 });
    for (const p of s.players) {
      expect(p.fields.length).toBe(2);
      expect(p.hand.length).toBe(5);
      expect(p.thirdFieldBought).toBe(false);
    }
    expect(s.deck.length).toBe(154 - 20);
  });

  it('5p init', () => {
    const s = init({ variant: '4-5p', players: PLAYERS5, seed: 3 });
    expect(s.players.length).toBe(5);
    expect(s.deck.length).toBe(154 - 25);
  });

  it('rejects wrong player count for variant', () => {
    expect(() => init({ variant: '3p', players: PLAYERS4, seed: 1 })).toThrow();
    expect(() => init({ variant: '4-5p', players: PLAYERS3, seed: 1 })).toThrow();
  });
});

// ──────────────── helpers to drive engine ────────────────
function rig(state: GameState): GameState {
  // For deterministic tests we override hands/fields/deck after init.
  return state;
}

describe('planting: hand order is preserved, second plant optional', () => {
  it('PLANT_HAND_FRONT consumes the FRONT of hand', () => {
    let s = init({ variant: '3p', players: PLAYERS3, seed: 42 });
    const before = s.players[0].hand[0];
    s = apply(s, { type: 'PLANT_HAND_FRONT', seat: 0, fieldIdx: 0 });
    expect(s.players[0].fields[0].bean).toBe(before);
    expect(s.players[0].fields[0].count).toBe(1);
    expect(s.players[0].hand.length).toBe(4);
    expect(s.plantedFrontThisTurn).toBe(true);
    expect(s.phase).toBe('PLANT_1');
  });

  it('SKIP_SECOND_PLANT moves to REVEAL phase', () => {
    let s = init({ variant: '3p', players: PLAYERS3, seed: 42 });
    s = apply(s, { type: 'PLANT_HAND_FRONT', seat: 0, fieldIdx: 0 });
    s = apply(s, { type: 'SKIP_SECOND_PLANT', seat: 0 });
    expect(s.phase).toBe('REVEAL');
  });

  it('cannot plant second before first', () => {
    let s = init({ variant: '3p', players: PLAYERS3, seed: 42 });
    expect(() =>
      apply(s, { type: 'PLANT_HAND_SECOND', seat: 0, fieldIdx: 0 }),
    ).toThrow(GameError);
  });

  it('cannot plant on a field that has a different bean', () => {
    let s = init({ variant: '3p', players: PLAYERS3, seed: 42 });
    // Manually force two different beans at front
    s.players[0].hand = ['coffee', 'wax', 'wax', 'wax', 'wax'];
    s.players[0].fields[0] = { bean: 'wax', count: 1 };
    expect(() =>
      apply(s, { type: 'PLANT_HAND_FRONT', seat: 0, fieldIdx: 0 }),
    ).toThrow(GameError);
  });
});

describe('harvest mechanic: flip coins, discard the rest, reshuffle', () => {
  it('harvest with 5 stink → 2 coins, 3 cards to discard', () => {
    let s = init({ variant: '3p', players: PLAYERS3, seed: 7 });
    s.players[0].fields[0] = { bean: 'stink', count: 5 };
    s.players[0].fields[1] = { bean: null, count: 0 };
    s.players[0].fields[2] = { bean: null, count: 0 };
    const discardBefore = s.discard.length;
    s = apply(s, { type: 'HARVEST', seat: 0, fieldIdx: 0 });
    expect(s.players[0].coins).toBe(2);
    expect(s.discard.length).toBe(discardBefore + 3);
    expect(s.players[0].fields[0]).toEqual({ bean: null, count: 0 });
  });

  it('harvest 1-card field blocked unless all fields are 1 card', () => {
    let s = init({ variant: '3p', players: PLAYERS3, seed: 11 });
    s.players[0].fields = [
      { bean: 'red', count: 1 },
      { bean: 'soy', count: 3 },
      { bean: null, count: 0 },
    ];
    expect(() => apply(s, { type: 'HARVEST', seat: 0, fieldIdx: 0 })).toThrow(GameError);
    // Now make all fields ≤ 1
    s.players[0].fields = [
      { bean: 'red', count: 1 },
      { bean: 'soy', count: 1 },
      { bean: null, count: 0 },
    ];
    s = apply(s, { type: 'HARVEST', seat: 0, fieldIdx: 0 });
    expect(s.players[0].coins).toBe(0); // 1 red = 0 coins, but harvest is legal
    expect(s.players[0].fields[0]).toEqual({ bean: null, count: 0 });
  });

  it('reshuffle increments deckCyclesUsed when deck empties', () => {
    let s = init({ variant: '3p', players: PLAYERS3, seed: 99 });
    // Force the deck to be empty and discard to have content
    s.deck = [];
    s.discard = ['coffee', 'wax', 'blue'];
    // Set up a draw scenario: end turn into REVEAL
    s.phase = 'REVEAL';
    s = apply(s, { type: 'REVEAL_TWO', seat: 0 });
    expect(s.deckCyclesUsed).toBe(1);
  });

  it('game ends after deck cycles reach limit (3p → 2 cycles)', () => {
    let s = init({ variant: '3p', players: PLAYERS3, seed: 99 });
    s.deck = [];
    s.discard = ['coffee'];
    s.deckCyclesUsed = 1; // one more reshuffle ends the game
    s.phase = 'REVEAL';
    s = apply(s, { type: 'REVEAL_TWO', seat: 0 });
    expect(s.phase).toBe('FINISHED');
  });
});

describe('trade: cards leave hand only on accept', () => {
  it('proposal does not move cards; acceptance does', () => {
    let s = init({ variant: '4-5p', players: PLAYERS4, seed: 5 });
    // Force phase to TRADE and known hands/revealed
    s.phase = 'TRADE';
    s.turnSeat = 0;
    s.revealed = ['red'];
    s.players[0].hand = ['blue', 'blue', 'green'];
    s.players[1].hand = ['soy', 'coffee'];
    const handA = s.players[0].hand.slice();
    const handB = s.players[1].hand.slice();
    s = apply(s, {
      type: 'PROPOSE_TRADE',
      seat: 0,
      toSeat: 1,
      give: ['blue'],
      want: ['soy'],
      giveSource: 'hand',
    });
    // Cards must not move yet
    expect(s.players[0].hand).toEqual(handA);
    expect(s.players[1].hand).toEqual(handB);
    const pid = s.proposals[0].id;
    // Live-trade model: both parties must explicitly accept before the trade commits.
    s = apply(s, { type: 'ACCEPT_PROPOSAL', seat: 1, proposalId: pid });
    // Only one side accepted yet — nothing moves
    expect(s.players[0].hand).toEqual(handA);
    expect(s.players[1].hand).toEqual(handB);
    s = apply(s, { type: 'ACCEPT_PROPOSAL', seat: 0, proposalId: pid });
    // After both accept: blue removed from A, added to B's pendingPlant; soy from B → A pending
    expect(s.players[0].hand.sort()).toEqual(['blue', 'green'].sort());
    expect(s.players[1].hand).toEqual(['coffee']);
    expect(s.players[1].pendingPlant).toContain('blue');
    expect(s.players[0].pendingPlant).toContain('soy');
  });

  it('counter-proposal respects depth limit', () => {
    let s = init({ variant: '4-5p', players: PLAYERS4, seed: 6 });
    s.phase = 'TRADE';
    s.turnSeat = 0;
    s.revealed = [];
    s.players[0].hand = ['blue', 'blue'];
    s.players[1].hand = ['soy', 'soy'];
    s = apply(s, {
      type: 'PROPOSE_TRADE',
      seat: 0,
      toSeat: 1,
      give: ['blue'],
      want: ['soy'],
      giveSource: 'hand',
    });
    let pid = s.proposals[0].id;
    // 5 counters allowed; 6th must throw
    for (let i = 1; i <= 5; i++) {
      s = apply(s, {
        type: 'COUNTER_TRADE',
        seat: i % 2 === 1 ? 1 : 0,
        parentId: pid,
        give: i % 2 === 1 ? ['soy'] : ['blue'],
        want: i % 2 === 1 ? ['blue'] : ['soy'],
      });
      pid = s.proposals[s.proposals.length - 1].id;
    }
    expect(() =>
      apply(s, {
        type: 'COUNTER_TRADE',
        seat: 1,
        parentId: pid,
        give: ['soy'],
        want: ['blue'],
      }),
    ).toThrow(GameError);
  });

  it('non-current player can pre-propose to current player', () => {
    let s = init({ variant: '4-5p', players: PLAYERS4, seed: 8 });
    s.phase = 'TRADE';
    s.turnSeat = 0;
    s.revealed = ['red'];
    s.players[0].hand = ['blue'];
    s.players[2].hand = ['red', 'green'];
    s = apply(s, {
      type: 'PROPOSE_TRADE_TO_CURRENT',
      seat: 2,
      give: ['green'],
      want: ['blue'], // from current player's hand
    });
    expect(s.proposals[0].fromSeat).toBe(2);
    expect(s.proposals[0].toSeat).toBe(0);
  });

  it('gift moves give-cards to recipient pendingPlant', () => {
    let s = init({ variant: '4-5p', players: PLAYERS4, seed: 12 });
    s.phase = 'TRADE';
    s.turnSeat = 0;
    s.revealed = ['red'];
    s.players[0].hand = ['blue'];
    s = apply(s, {
      type: 'OFFER_GIFT',
      seat: 0,
      toSeat: 1,
      give: ['red'],
      giveSource: 'revealed',
    });
    const pid = s.proposals[0].id;
    s = apply(s, { type: 'ACCEPT_GIFT', seat: 1, proposalId: pid });
    expect(s.revealed).toEqual([]);
    expect(s.players[1].pendingPlant).toEqual(['red']);
  });
});

describe('inquiries', () => {
  it('ASK_HAS_BEAN creates an inquiry, ANSWER fills it', () => {
    let s = init({ variant: '4-5p', players: PLAYERS4, seed: 13 });
    s = apply(s, { type: 'ASK_HAS_BEAN', seat: 0, toSeat: 1, bean: 'coffee' });
    expect(s.inquiries.length).toBe(1);
    const id = s.inquiries[0].id;
    s = apply(s, { type: 'ANSWER_INQUIRY', seat: 1, inquiryId: id, value: true });
    expect(s.inquiries[0].answer?.value).toBe(true);
  });

  it('rejects answer from non-recipient', () => {
    let s = init({ variant: '4-5p', players: PLAYERS4, seed: 14 });
    s = apply(s, { type: 'ASK_BEAN_COUNT', seat: 0, toSeat: 2, bean: 'red' });
    const id = s.inquiries[0].id;
    expect(() =>
      apply(s, { type: 'ANSWER_INQUIRY', seat: 1, inquiryId: id, value: 3 }),
    ).toThrow(GameError);
  });
});

describe('view masking', () => {
  it('hides other players hands', () => {
    const s = init({ variant: '4-5p', players: PLAYERS4, seed: 22 });
    const v = viewFor(s, 'a');
    expect(v.selfSeat).toBe(0);
    expect(v.players[0].hand).toBeDefined();
    expect(v.players[1].hand).toBeUndefined();
    expect(v.players[1].handCount).toBe(5);
  });
});

describe('end-to-end turn loop', () => {
  it('a full turn cycles through PLANT_1 → REVEAL → TRADE → DRAW', () => {
    let s = init({ variant: '4-5p', players: PLAYERS4, seed: 33 });
    s = apply(s, { type: 'PLANT_HAND_FRONT', seat: 0, fieldIdx: 0 });
    s = apply(s, { type: 'SKIP_SECOND_PLANT', seat: 0 });
    expect(s.phase).toBe('REVEAL');
    s = apply(s, { type: 'REVEAL_TWO', seat: 0 });
    expect(s.phase).toBe('TRADE');
    expect(s.revealed.length).toBe(2);
    s = apply(s, { type: 'END_TRADE_PHASE', seat: 0 });
    // Revealed cards move to pendingPlant
    expect(s.phase).toBe('PLANT_PENDING');
    while (s.players[0].pendingPlant.length > 0) {
      // Plant each onto an empty or matching field
      const bean = s.players[0].pendingPlant[0];
      let targetIdx = s.players[0].fields.findIndex(
        (f) => f.bean === bean && f.count > 0,
      );
      if (targetIdx < 0) {
        targetIdx = s.players[0].fields.findIndex(
          (f) => f.bean === null || f.count === 0,
        );
        if (targetIdx < 0) {
          // need to harvest to free a field
          // for the test, just harvest field 0 if it has bean
          s = apply(s, { type: 'HARVEST', seat: 0, fieldIdx: 0 });
          continue;
        }
      }
      s = apply(s, {
        type: 'PLANT_PENDING',
        seat: 0,
        cardIdx: 0,
        fieldIdx: targetIdx,
      });
    }
    // After PLANT_PENDING completes, auto-draw runs and turn advances.
    expect(s.turnSeat).toBe(1);
    expect(s.phase).toBe('PLANT_1');
    expect(s.plantedFrontThisTurn).toBe(false);
  });
});

describe('third field purchase', () => {
  it('4-5p: BUY_THIRD_FIELD spends 3 coins and adds a field', () => {
    let s = init({ variant: '4-5p', players: PLAYERS4, seed: 50 });
    s.players[0].coins = 5;
    s = apply(s, { type: 'BUY_THIRD_FIELD', seat: 0 });
    expect(s.players[0].fields.length).toBe(3);
    expect(s.players[0].coins).toBe(2);
    expect(s.players[0].thirdFieldBought).toBe(true);
  });

  it('3p: BUY_THIRD_FIELD is rejected (already has 3)', () => {
    const s = init({ variant: '3p', players: PLAYERS3, seed: 51 });
    expect(() => apply(s, { type: 'BUY_THIRD_FIELD', seat: 0 })).toThrow(GameError);
  });

  it('rejects when insufficient coins', () => {
    const s = init({ variant: '4-5p', players: PLAYERS4, seed: 52 });
    expect(() => apply(s, { type: 'BUY_THIRD_FIELD', seat: 0 })).toThrow(GameError);
  });
});

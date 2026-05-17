import { describe, expect, it } from 'vitest';
import { apply, init, viewFor } from '@/lib/game/engine';
import type { GameState, PlayerView } from '@/lib/game/engine';
import { pickBotAction } from '@/lib/bot/policy';
import {
  beanMarketValue,
  bestPlantGain,
  EMPTY_FIELD_VALUE,
  fieldValue,
  remainingByBean,
} from '@/lib/bot/value';
import { runBotsToStable } from '@/lib/server/botLoop';

const BOT3 = [
  { id: 'bot_alpha', nickname: '봇 알파' },
  { id: 'bot_beta', nickname: '봇 베타' },
  { id: 'bot_gamma', nickname: '봇 감마' },
];

function freshState(seed = 7): GameState {
  return init({ variant: '3p', players: BOT3, seed });
}

function selfView(state: GameState, seat: number): PlayerView {
  return viewFor(state, state.players[seat].id);
}

// ─────────────────────── value functions ───────────────────────

describe('value: remainingByBean', () => {
  it('hidden total equals deck+discard+others.hand+others.pending+all.coins', () => {
    const s = freshState();
    const v = selfView(s, 0);
    const { remaining, hiddenPool } = remainingByBean(v);
    // Sum of remaining should equal hiddenPool when game is consistent (no harvested coins yet at start).
    const remainSum = Object.values(remaining).reduce((a, b) => a + b, 0);
    expect(remainSum).toBe(hiddenPool);
  });
});

describe('value: fieldValue', () => {
  it('empty field returns EMPTY_FIELD_VALUE', () => {
    const info = remainingByBean(selfView(freshState(), 0));
    expect(fieldValue({ bean: null, count: 0 }, info)).toBe(EMPTY_FIELD_VALUE);
  });

  it('more coffee = at least as valuable', () => {
    const info = remainingByBean(selfView(freshState(), 0));
    const v1 = fieldValue({ bean: 'coffee', count: 1 }, info);
    const v3 = fieldValue({ bean: 'coffee', count: 3 }, info);
    const v7 = fieldValue({ bean: 'coffee', count: 7 }, info);
    expect(v3).toBeGreaterThanOrEqual(v1);
    expect(v7).toBeGreaterThanOrEqual(v3);
  });
});

describe('value: beanMarketValue', () => {
  it('scarcity bumps value: less remaining → higher price', () => {
    const s = freshState();
    const info = remainingByBean(selfView(s, 0));
    const richInfo = { ...info, remaining: { ...info.remaining, coffee: 24 } };
    const lowInfo = { ...info, remaining: { ...info.remaining, coffee: 2 } };
    expect(beanMarketValue('coffee', lowInfo)).toBeGreaterThan(beanMarketValue('coffee', richInfo));
  });
});

describe('value: bestPlantGain', () => {
  it('prefers same-bean field over empty field', () => {
    const info = remainingByBean(selfView(freshState(), 0));
    const fields = [
      { bean: 'coffee', count: 2 } as const,
      { bean: null, count: 0 },
      { bean: null, count: 0 },
    ];
    const r = bestPlantGain('coffee', fields, info);
    expect(r.fieldIdx).toBe(0);
    expect(r.gain).toBeGreaterThan(0);
  });
});

// ─────────────────────── policy ───────────────────────

describe('policy: inquiry answering', () => {
  it('answers HAS_BEAN truthfully', () => {
    const s = freshState(13);
    // Give seat 1 a known hand
    s.players[1].hand = ['coffee', 'coffee', 'blue', 'red', 'soy'];
    s.inquiries.push({
      id: 'q1',
      fromSeat: 0,
      toSeat: 1,
      kind: 'HAS_BEAN',
      bean: 'coffee',
    });
    const view = selfView(s, 1);
    const action = pickBotAction(view, 1);
    expect(action?.type).toBe('ANSWER_INQUIRY');
    if (action?.type === 'ANSWER_INQUIRY') {
      expect(action.value).toBe(true);
    }
  });

  it('answers BEAN_COUNT with exact count', () => {
    const s = freshState(13);
    s.players[1].hand = ['coffee', 'coffee', 'coffee', 'blue', 'red'];
    s.inquiries.push({
      id: 'q2',
      fromSeat: 0,
      toSeat: 1,
      kind: 'BEAN_COUNT',
      bean: 'coffee',
    });
    const action = pickBotAction(selfView(s, 1), 1);
    expect(action?.type).toBe('ANSWER_INQUIRY');
    if (action?.type === 'ANSWER_INQUIRY') {
      expect(action.value).toBe(3);
    }
  });
});

describe('policy: plant phase', () => {
  it('PLANT_1 picks a field index in range', () => {
    const s = freshState();
    const action = pickBotAction(selfView(s, 0), 0);
    expect(action?.type).toBe('PLANT_HAND_FRONT');
    if (action?.type === 'PLANT_HAND_FRONT') {
      expect(action.fieldIdx).toBeGreaterThanOrEqual(0);
      expect(action.fieldIdx).toBeLessThan(s.players[0].fields.length);
    }
  });
});

describe('policy: trade phase ends without humans', () => {
  it('eventually emits END_TRADE_PHASE in a bots-only game', () => {
    let s = freshState(21);
    // Skip directly to TRADE phase for bot 0
    while (s.phase !== 'TRADE') {
      s = applyOnce(s);
      if (s.phase === 'FINISHED') break;
    }
    expect(s.phase).toBe('TRADE');
    // Run bot loop one step at a time until TRADE phase ends
    let safety = 50;
    while (s.phase === 'TRADE' && safety-- > 0) {
      const before = s.phase;
      s = applyOnce(s);
      if (s.phase !== before) break;
    }
    expect(s.phase).not.toBe('TRADE');
  });
});

function applyOnce(state: GameState): GameState {
  const ordered = state.players.map((_, i) => i).sort((a, b) => {
    if (a === state.turnSeat) return -1;
    if (b === state.turnSeat) return 1;
    return a - b;
  });
  for (const seat of ordered) {
    const view = viewFor(state, state.players[seat].id);
    const action = pickBotAction(view, seat);
    if (!action) continue;
    try {
      return apply(state, action);
    } catch {
      continue;
    }
  }
  return state;
}

// ─────────────────────── integration ───────────────────────

describe('policy: trade proposal handling', () => {
  it('waits silently while proposer has not accepted yet (mid-edit)', () => {
    const s = freshState(31);
    // Move to TRADE phase
    let st = s;
    while (st.phase !== 'TRADE') st = applyOnce(st);
    // Inject a proposal from human (seat 0) to bot (seat 1) that proposer hasn't accepted
    st.proposals.push({
      id: 'mid_edit',
      fromSeat: 0,
      toSeat: 1,
      kind: 'TRADE',
      give: ['coffee'],
      want: ['blue'],
      giveSource: 'hand',
      depth: 0,
      status: 'PENDING',
      acceptedBy: [], // proposer hasn't finalized
    });
    const action = pickBotAction(viewFor(st, st.players[1].id), 1);
    // Bot must NOT decline/accept while proposal is being composed
    expect(action?.type).not.toBe('DECLINE_PROPOSAL');
    expect(action?.type).not.toBe('ACCEPT_PROPOSAL');
  });

  it('fills in want side when receiving a proposal with empty want', () => {
    const s = freshState(31);
    let st = s;
    while (st.phase !== 'TRADE') st = applyOnce(st);
    // Set bot 1 with a hand and an empty want proposal directed at it
    st.players[1].hand = ['coffee', 'stink', 'red', 'blue', 'green'];
    st.players[1].fields = [
      { bean: 'coffee', count: 2 },
      { bean: null, count: 0 },
      { bean: null, count: 0 },
    ];
    st.players[0].hand = ['coffee'];
    st.proposals.push({
      id: 'open_want',
      fromSeat: 0,
      toSeat: 1,
      kind: 'TRADE',
      give: ['coffee'],
      want: [],
      giveSource: 'hand',
      depth: 0,
      status: 'PENDING',
      acceptedBy: [],
    });
    const action = pickBotAction(viewFor(st, st.players[1].id), 1);
    expect(action?.type).toBe('SET_PROPOSAL_WANT');
    if (action?.type === 'SET_PROPOSAL_WANT') {
      expect(action.cards.length).toBeGreaterThan(0);
    }
  });

  it('accepts a clearly favorable finalized trade', () => {
    const s = freshState(31);
    let st = s;
    while (st.phase !== 'TRADE') st = applyOnce(st);
    // Set up bot 1 with a coffee field and a junk hand card
    st.players[1].fields = [
      { bean: 'coffee', count: 3 },
      { bean: null, count: 0 },
      { bean: null, count: 0 },
    ];
    st.players[1].hand = ['stink', 'red', 'green', 'soy', 'wax'];
    st.players[0].hand = ['coffee'];
    st.proposals.push({
      id: 'good_trade',
      fromSeat: 0,
      toSeat: 1,
      kind: 'TRADE',
      give: ['coffee'],
      want: ['stink'],
      giveSource: 'hand',
      depth: 0,
      status: 'PENDING',
      acceptedBy: [0],
    });
    const action = pickBotAction(viewFor(st, st.players[1].id), 1);
    expect(action?.type).toBe('ACCEPT_PROPOSAL');
  });
});

describe('bots-only game can finish', () => {
  it('3 bots play a full 3p game to FINISHED with non-negative scores', () => {
    const s = freshState(99);
    const final = runBotsToStable(s);
    expect(final.phase).toBe('FINISHED');
    for (const p of final.players) {
      expect(p.coins).toBeGreaterThanOrEqual(0);
    }
    // At least someone scored
    const total = final.players.reduce((a, p) => a + p.coins, 0);
    expect(total).toBeGreaterThan(0);
  }, 30000);
});

describe('bot loop is a no-op with no bots', () => {
  it('returns same state when no players have bot_ prefix', () => {
    const human3 = init({
      variant: '3p',
      players: [
        { id: 'h1', nickname: 'A' },
        { id: 'h2', nickname: 'B' },
        { id: 'h3', nickname: 'C' },
      ],
      seed: 5,
    });
    const out = runBotsToStable(human3);
    expect(out).toBe(human3);
  });
});

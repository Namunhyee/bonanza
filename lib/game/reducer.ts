import type { BeanId } from './beans';
import { beanName } from './beans';
import { buildFullDeck, shuffle } from './deck';
import {
  canBuyThirdField,
  canHarvest,
  deckCyclesUntilEnd,
  excludedBeansFor,
  harvestField,
  shouldEndGame,
  startingFieldCount,
  startingHandSize,
  THIRD_FIELD_COST,
} from './rules';
import type {
  CardId,
  GameState,
  PlayerState,
  Proposal,
  Variant,
} from './types';
import { MAX_COUNTER_DEPTH } from './types';
import type { Action } from './actions';

export class GameError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

const fail = (code: string, msg: string): never => {
  throw new GameError(code, msg);
};

// ───────────────────────── helpers ─────────────────────────

function clone<T>(x: T): T {
  return structuredClone(x);
}

function pushLog(
  state: GameState,
  kind: string,
  message: string,
  seat?: number,
  meta?: Record<string, unknown>,
) {
  state.log.push({
    seq: ++state.seq,
    at: Date.now(),
    seat,
    kind,
    message,
    meta,
  });
}

function makeId(state: GameState): string {
  return `id_${++state.seq}_${(state.rng >>> 0).toString(16)}`;
}

/** Draw a single card from deck, reshuffling discard when empty. Returns null if nothing to draw. */
function drawOne(state: GameState): CardId | null {
  if (state.deck.length === 0) {
    if (state.discard.length === 0) return null;
    const { out, seed } = shuffle(state.discard, state.rng);
    state.deck = out;
    state.discard = [];
    state.rng = seed;
    state.deckCyclesUsed += 1;
    pushLog(state, 'RESHUFFLE', `덱이 비어 무덤을 셔플 (소진 ${state.deckCyclesUsed}회)`);
    if (shouldEndGame(state)) {
      finalize(state);
      return null;
    }
  }
  return state.deck.shift() ?? null;
}

function takeOne<T>(arr: T[], v: T): boolean {
  const i = arr.indexOf(v);
  if (i < 0) return false;
  arr.splice(i, 1);
  return true;
}

function takeMulti<T>(arr: T[], values: T[]): boolean {
  const work = arr.slice();
  for (const v of values) {
    const i = work.indexOf(v);
    if (i < 0) return false;
    work.splice(i, 1);
  }
  arr.length = 0;
  arr.push(...work);
  return true;
}

function containsMulti<T>(arr: T[], values: T[]): boolean {
  const work = arr.slice();
  for (const v of values) {
    const i = work.indexOf(v);
    if (i < 0) return false;
    work.splice(i, 1);
  }
  return true;
}

function plantOnce(p: PlayerState, bean: BeanId, fieldIdx: number): void {
  const f = p.fields[fieldIdx];
  if (!f) throw new GameError('FIELD_OOB', '존재하지 않는 콩밭입니다');
  if (f.bean !== null && f.count > 0 && f.bean !== bean) {
    throw new GameError('FIELD_MISMATCH', '같은 밭에 다른 종류의 콩을 심을 수 없습니다');
  }
  if (f.bean === null || f.count === 0) {
    f.bean = bean;
    f.count = 1;
  } else {
    f.count += 1;
  }
}

function applyHarvest(state: GameState, seat: number, fieldIdx: number): void {
  const p = state.players[seat];
  if (!canHarvest(p, fieldIdx)) {
    fail(
      'HARVEST_BLOCKED',
      '지금 수확할 수 없습니다 (1장 콩밭은 모든 밭이 1장일 때만 수확 가능)',
    );
  }
  const h = harvestField(p, fieldIdx);
  if (!h) fail('HARVEST_EMPTY', '비어있는 콩밭');
  p.coins += h!.coinsGained;
  for (let i = 0; i < h!.toDiscard; i++) state.discard.push(h!.bean);
  p.fields[fieldIdx] = { bean: null, count: 0 };
  pushLog(
    state,
    'HARVEST',
    `${p.nickname}이(가) ${fieldIdx + 1}번 밭 ${beanName(h!.bean)} 수확 → ${h!.coinsGained}코인 (${h!.toDiscard}장 무덤행)`,
    seat,
    { bean: h!.bean, coins: h!.coinsGained, discarded: h!.toDiscard },
  );
}

function finalize(state: GameState): void {
  state.phase = 'FINISHED';
  for (const p of state.players) {
    for (let i = 0; i < p.fields.length; i++) {
      const f = p.fields[i];
      if (f.bean === null || f.count === 0) continue;
      const h = harvestField(p, i)!;
      p.coins += h.coinsGained;
      for (let j = 0; j < h.toDiscard; j++) state.discard.push(h.bean);
      p.fields[i] = { bean: null, count: 0 };
    }
  }
  pushLog(state, 'GAME_END', '게임 종료');
}

function makeFields(variant: Variant) {
  const n = startingFieldCount(variant);
  return Array.from({ length: n }, () => ({ bean: null as BeanId | null, count: 0 }));
}

function anyPendingPlant(state: GameState): boolean {
  return state.players.some((p) => p.pendingPlant.length > 0);
}

/** Draw 3 (or remaining) into current player's hand, reshuffling discard when needed, then advance turn. */
function autoDrawAndEndTurn(state: GameState): void {
  if ((state.phase as string) === 'FINISHED') return;
  const p = state.players[state.turnSeat];
  for (let i = 0; i < 3; i++) {
    const c = drawOne(state);
    if ((state.phase as string) === 'FINISHED') return;
    if (c == null) break;
    p.hand.push(c);
  }
  pushLog(state, 'DRAW', `${p.nickname} 카드 보충`, state.turnSeat);
  state.turnSeat = (state.turnSeat + 1) % state.players.length;
  state.phase = 'PLANT_1';
  state.plantedFrontThisTurn = false;
  expireOpenProposals(state);
}

function expireOpenProposals(state: GameState): void {
  for (const p of state.proposals) if (p.status === 'PENDING') p.status = 'EXPIRED';
}

// ───────────────────────── init ─────────────────────────

export type InitOptions = {
  variant: Variant;
  players: Array<{ id: string; nickname: string }>;
  seed?: number;
};

export function init(opts: InitOptions): GameState {
  if (opts.variant === '3p' && opts.players.length !== 3) {
    fail('VARIANT_MISMATCH', '3인 룰은 정확히 3명이어야 합니다');
  }
  if (opts.variant === '4-5p' && (opts.players.length < 4 || opts.players.length > 5)) {
    fail('VARIANT_MISMATCH', '4-5인 룰은 4~5명이어야 합니다');
  }
  let seed = opts.seed ?? (Date.now() & 0xffffffff);
  if (seed === 0) seed = 0x12345678;

  const fullDeck = buildFullDeck(excludedBeansFor(opts.variant));
  const { out: shuffled, seed: seed2 } = shuffle(fullDeck, seed);

  const players: PlayerState[] = opts.players.map((p) => ({
    id: p.id,
    nickname: p.nickname,
    hand: [],
    fields: makeFields(opts.variant),
    coins: 0,
    thirdFieldBought: opts.variant === '3p',
    pendingPlant: [],
  }));

  const deck = shuffled;
  const handSize = startingHandSize(opts.variant);
  for (let r = 0; r < handSize; r++) {
    for (const p of players) {
      const c = deck.shift();
      if (!c) fail('DEAL', '카드가 부족합니다');
      p.hand.push(c!);
    }
  }

  const state: GameState = {
    variant: opts.variant,
    players,
    deck,
    discard: [],
    deckCyclesUsed: 0,
    turnSeat: 0,
    phase: 'PLANT_1',
    revealed: [],
    proposals: [],
    inquiries: [],
    log: [],
    plantedFrontThisTurn: false,
    seq: 0,
    rng: seed2,
  };
  pushLog(state, 'GAME_START', `게임 시작 (${opts.variant})`);
  return state;
}

// ───────────────────────── apply ─────────────────────────

export function apply(prev: GameState, action: Action): GameState {
  const state = clone(prev);
  if (state.phase === 'FINISHED') fail('FINISHED', '게임이 이미 종료되었습니다');

  switch (action.type) {
    // ── PLANT_1 ───────────────────────────────────────────────────────
    case 'PLANT_HAND_FRONT': {
      if (state.phase !== 'PLANT_1') fail('PHASE', '심기 단계가 아닙니다');
      if (action.seat !== state.turnSeat) fail('NOT_TURN', '내 차례가 아닙니다');
      if (state.plantedFrontThisTurn) fail('ALREADY_PLANTED', '이미 첫 카드를 심었습니다');
      const p = state.players[action.seat];
      if (p.hand.length === 0) {
        state.plantedFrontThisTurn = true;
        state.phase = 'REVEAL';
        pushLog(state, 'PLANT_SKIP', `${p.nickname}: 손에 카드가 없어 심기 생략`, action.seat);
        return state;
      }
      const bean = p.hand.shift()!;
      plantOnce(p, bean, action.fieldIdx);
      state.plantedFrontThisTurn = true;
      pushLog(state, 'PLANT', `${p.nickname}이(가) ${beanName(bean)}을(를) ${action.fieldIdx + 1}번 밭에 심음`, action.seat, { bean });
      return state;
    }

    case 'PLANT_HAND_SECOND': {
      if (state.phase !== 'PLANT_1') fail('PHASE', '심기 단계가 아닙니다');
      if (action.seat !== state.turnSeat) fail('NOT_TURN', '내 차례가 아닙니다');
      if (!state.plantedFrontThisTurn) fail('ORDER', '첫 카드를 먼저 심어야 합니다');
      const p = state.players[action.seat];
      if (p.hand.length === 0) fail('HAND_EMPTY', '손에 카드가 없습니다');
      const bean = p.hand.shift()!;
      plantOnce(p, bean, action.fieldIdx);
      pushLog(state, 'PLANT2', `${p.nickname}이(가) ${beanName(bean)}을(를) ${action.fieldIdx + 1}번 밭에 추가 심기`, action.seat, { bean });
      state.phase = 'REVEAL';
      return state;
    }

    case 'SKIP_SECOND_PLANT': {
      if (state.phase !== 'PLANT_1') fail('PHASE', '심기 단계가 아닙니다');
      if (action.seat !== state.turnSeat) fail('NOT_TURN', '내 차례가 아닙니다');
      if (!state.plantedFrontThisTurn) fail('ORDER', '첫 카드를 먼저 심어야 합니다');
      state.phase = 'REVEAL';
      return state;
    }

    // ── REVEAL ────────────────────────────────────────────────────────
    case 'REVEAL_TWO': {
      if (state.phase !== 'REVEAL') fail('PHASE', '공개 단계가 아닙니다');
      if (action.seat !== state.turnSeat) fail('NOT_TURN', '내 차례가 아닙니다');
      for (let i = 0; i < 2; i++) {
        const c = drawOne(state);
        if (state.phase === 'FINISHED') return state;
        if (c == null) break;
        state.revealed.push(c);
      }
      pushLog(state, 'REVEAL', `덱에서 ${state.revealed.length}장 공개`, action.seat, { cards: state.revealed.slice() });
      state.phase = 'TRADE';
      return state;
    }

    // ── TRADE: proposals ──────────────────────────────────────────────
    case 'PROPOSE_TRADE': {
      if (state.phase !== 'TRADE') fail('PHASE', '거래 단계가 아닙니다');
      if (action.seat !== state.turnSeat) fail('NOT_TURN', '현재 플레이어만 가능');
      if (action.toSeat === action.seat) fail('SELF', '자기 자신과 거래할 수 없습니다');
      validateProposerCards(state, action.seat, action.give, action.giveSource);
      if (!containsMulti(state.players[action.toSeat].hand, action.want))
        fail('WANT_MISSING', '상대가 요구한 카드를 가지고 있지 않습니다');
      const p: Proposal = {
        id: makeId(state),
        fromSeat: action.seat,
        toSeat: action.toSeat,
        kind: 'TRADE',
        give: action.give,
        want: action.want,
        giveSource: action.giveSource,
        depth: 0,
        status: 'PENDING',
        acceptedBy: [action.seat],
      };
      state.proposals.push(p);
      pushLog(state, 'PROPOSE_TRADE', `${state.players[action.seat].nickname} → ${state.players[action.toSeat].nickname} 거래 협상 시작`, action.seat, { proposalId: p.id });
      return state;
    }

    case 'PROPOSE_TRADE_TO_CURRENT': {
      if (state.phase !== 'TRADE') fail('PHASE', '거래 단계가 아닙니다');
      if (action.seat === state.turnSeat) fail('NOT_OTHER', '현재 플레이어는 이 액션을 사용할 수 없습니다');
      if (!containsMulti(state.players[action.seat].hand, action.give))
        fail('GIVE_MISSING', '제안한 카드를 손에 가지고 있지 않습니다');
      const cur = state.players[state.turnSeat];
      const curPool = [...cur.hand, ...state.revealed];
      if (!containsMulti(curPool, action.want))
        fail('WANT_MISSING', '현재 플레이어가 요구된 카드를 가지고 있지 않습니다');
      const p: Proposal = {
        id: makeId(state),
        fromSeat: action.seat,
        toSeat: state.turnSeat,
        kind: 'TRADE',
        give: action.give,
        want: action.want,
        giveSource: 'hand',
        depth: 0,
        status: 'PENDING',
        acceptedBy: [action.seat],
      };
      state.proposals.push(p);
      pushLog(state, 'PROPOSE_TO_CURRENT', `${state.players[action.seat].nickname} → ${state.players[state.turnSeat].nickname} 거래 협상 시작`, action.seat, { proposalId: p.id });
      return state;
    }

    case 'COUNTER_TRADE': {
      if (state.phase !== 'TRADE') fail('PHASE', '거래 단계가 아닙니다');
      const parent = state.proposals.find((p) => p.id === action.parentId);
      if (!parent) fail('NO_PROPOSAL', '원본 제안을 찾을 수 없습니다');
      if (parent!.status !== 'PENDING') fail('PROPOSAL_CLOSED', '이미 처리된 제안입니다');
      if (parent!.toSeat !== action.seat) fail('NOT_RECIPIENT', '제안 수신자만 역제안할 수 있습니다');
      if (parent!.depth >= MAX_COUNTER_DEPTH) fail('DEPTH', `역제안 횟수 한도 (${MAX_COUNTER_DEPTH}) 초과`);
      const newFrom = action.seat;
      const newTo = parent!.fromSeat;
      const giveSource: 'hand' | 'mixed' = newFrom === state.turnSeat ? 'mixed' : 'hand';
      validateProposerCards(state, newFrom, action.give, giveSource);
      const wantPool =
        newTo === state.turnSeat
          ? [...state.players[newTo].hand, ...state.revealed]
          : state.players[newTo].hand;
      if (!containsMulti(wantPool, action.want))
        fail('WANT_MISSING', '상대가 요구한 카드를 가지고 있지 않습니다');
      parent!.status = 'COUNTERED';
      const counter: Proposal = {
        id: makeId(state),
        fromSeat: newFrom,
        toSeat: newTo,
        kind: 'TRADE',
        give: action.give,
        want: action.want,
        giveSource,
        parentId: parent!.id,
        depth: parent!.depth + 1,
        status: 'PENDING',
        acceptedBy: [newFrom],
      };
      state.proposals.push(counter);
      pushLog(state, 'COUNTER', `${state.players[newFrom].nickname} 역제안 (깊이 ${counter.depth})`, action.seat, { proposalId: counter.id, parentId: parent!.id });
      return state;
    }

    case 'ACCEPT_PROPOSAL': {
      if (state.phase !== 'TRADE') fail('PHASE', '거래 단계가 아닙니다');
      const p = state.proposals.find((x) => x.id === action.proposalId);
      if (!p) fail('NO_PROPOSAL', '제안을 찾을 수 없습니다');
      if (p!.kind !== 'TRADE') fail('NOT_TRADE', '거래 제안이 아닙니다');
      if (p!.fromSeat !== action.seat && p!.toSeat !== action.seat)
        fail('NOT_PARTY', '제안 당사자만 수락할 수 있습니다');
      if (p!.status !== 'PENDING') fail('PROPOSAL_CLOSED', '이미 처리된 제안입니다');
      if (!p!.acceptedBy.includes(action.seat)) p!.acceptedBy.push(action.seat);
      pushLog(state, 'ACCEPT', `${state.players[action.seat].nickname} 거래 수락`, action.seat, { proposalId: p!.id });
      tryCommitIfBothAccepted(state, p!);
      return state;
    }

    case 'UNACCEPT_PROPOSAL': {
      if (state.phase !== 'TRADE') fail('PHASE', '거래 단계가 아닙니다');
      const p = state.proposals.find((x) => x.id === action.proposalId);
      if (!p) fail('NO_PROPOSAL', '제안을 찾을 수 없습니다');
      if (p!.status !== 'PENDING') fail('PROPOSAL_CLOSED', '이미 처리된 제안입니다');
      if (p!.fromSeat !== action.seat && p!.toSeat !== action.seat)
        fail('NOT_PARTY', '제안 당사자만 가능');
      const i = p!.acceptedBy.indexOf(action.seat);
      if (i >= 0) p!.acceptedBy.splice(i, 1);
      pushLog(state, 'UNACCEPT', `${state.players[action.seat].nickname} 수락 취소`, action.seat, { proposalId: p!.id });
      return state;
    }

    case 'CANCEL_PROPOSAL': {
      if (state.phase !== 'TRADE') fail('PHASE', '거래 단계가 아닙니다');
      const p = state.proposals.find((x) => x.id === action.proposalId);
      if (!p) fail('NO_PROPOSAL', '제안을 찾을 수 없습니다');
      if (p!.status !== 'PENDING') fail('PROPOSAL_CLOSED', '이미 처리된 제안입니다');
      if (p!.fromSeat !== action.seat && p!.toSeat !== action.seat)
        fail('NOT_PARTY', '제안 당사자만 취소할 수 있습니다');
      p!.status = 'CANCELLED';
      pushLog(state, 'CANCEL', `${state.players[action.seat].nickname} 거래 협상 취소`, action.seat, { proposalId: p!.id });
      return state;
    }

    case 'SET_PROPOSAL_GIVE': {
      if (state.phase !== 'TRADE') fail('PHASE', '거래 단계가 아닙니다');
      const p = state.proposals.find((x) => x.id === action.proposalId);
      if (!p) fail('NO_PROPOSAL', '제안을 찾을 수 없습니다');
      if (p!.status !== 'PENDING') fail('PROPOSAL_CLOSED', '이미 처리된 제안입니다');
      if (p!.fromSeat !== action.seat) fail('NOT_OWNER', '본인 측만 수정 가능');
      if (action.cards.length > 0) {
        const isCur = action.seat === state.turnSeat;
        if (!isCur && action.source !== 'hand') fail('SOURCE', '비현재 플레이어는 손 카드만 사용 가능');
        const pool =
          action.source === 'revealed'
            ? state.revealed
            : action.source === 'hand'
              ? state.players[action.seat].hand
              : [...state.players[action.seat].hand, ...state.revealed];
        if (!containsMulti(pool, action.cards)) fail('GIVE_MISSING', '카드 보유 부족');
      }
      p!.give = action.cards.slice();
      p!.giveSource = action.source;
      p!.acceptedBy = [];
      return state;
    }

    case 'SET_PROPOSAL_WANT': {
      if (state.phase !== 'TRADE') fail('PHASE', '거래 단계가 아닙니다');
      const p = state.proposals.find((x) => x.id === action.proposalId);
      if (!p) fail('NO_PROPOSAL', '제안을 찾을 수 없습니다');
      if (p!.status !== 'PENDING') fail('PROPOSAL_CLOSED', '이미 처리된 제안입니다');
      if (p!.toSeat !== action.seat) fail('NOT_OWNER', '본인 측만 수정 가능');
      if (action.cards.length > 0) {
        const pool =
          p!.toSeat === state.turnSeat
            ? [...state.players[p!.toSeat].hand, ...state.revealed]
            : state.players[p!.toSeat].hand;
        if (!containsMulti(pool, action.cards)) fail('GIVE_MISSING', '카드 보유 부족');
      }
      p!.want = action.cards.slice();
      p!.acceptedBy = [];
      return state;
    }

    case 'DECLINE_PROPOSAL': {
      const p = state.proposals.find((x) => x.id === action.proposalId);
      if (!p) fail('NO_PROPOSAL', '제안을 찾을 수 없습니다');
      if (p!.toSeat !== action.seat) fail('NOT_RECIPIENT', '제안 수신자만 거절할 수 있습니다');
      if (p!.status !== 'PENDING') fail('PROPOSAL_CLOSED', '이미 처리된 제안입니다');
      p!.status = 'DECLINED';
      pushLog(state, 'DECLINE', `${state.players[action.seat].nickname} 거래 거절`, action.seat, { proposalId: p!.id });
      return state;
    }

    case 'OFFER_GIFT': {
      if (state.phase !== 'TRADE') fail('PHASE', '거래 단계가 아닙니다');
      if (action.toSeat === action.seat) fail('SELF', '자기 자신에게 기증할 수 없습니다');
      if (action.seat === state.turnSeat) {
        validateProposerCards(state, action.seat, action.give, action.giveSource);
      } else {
        if (action.giveSource !== 'hand') fail('SOURCE', '비현재 플레이어는 손 카드만 기증 가능');
        if (!containsMulti(state.players[action.seat].hand, action.give))
          fail('GIVE_MISSING', '기증할 카드를 손에 가지고 있지 않습니다');
      }
      const p: Proposal = {
        id: makeId(state),
        fromSeat: action.seat,
        toSeat: action.toSeat,
        kind: 'GIFT',
        give: action.give,
        want: [],
        giveSource: action.giveSource,
        depth: 0,
        status: 'PENDING',
        acceptedBy: [action.seat],
      };
      state.proposals.push(p);
      pushLog(state, 'OFFER_GIFT', `${state.players[action.seat].nickname} → ${state.players[action.toSeat].nickname} 기증 제안`, action.seat, { proposalId: p.id });
      return state;
    }

    case 'ACCEPT_GIFT': {
      const p = state.proposals.find((x) => x.id === action.proposalId);
      if (!p) fail('NO_PROPOSAL', '제안을 찾을 수 없습니다');
      if (p!.kind !== 'GIFT') fail('NOT_GIFT', '기증 제안이 아닙니다');
      if (p!.toSeat !== action.seat) fail('NOT_RECIPIENT', '기증 대상자만 수락할 수 있습니다');
      if (p!.status !== 'PENDING') fail('PROPOSAL_CLOSED', '이미 처리된 제안입니다');
      if (!p!.acceptedBy.includes(action.seat)) p!.acceptedBy.push(action.seat);
      pushLog(state, 'ACCEPT_GIFT', `${state.players[action.seat].nickname} 기증 수락`, action.seat, { proposalId: p!.id });
      tryCommitIfBothAccepted(state, p!);
      return state;
    }

    case 'DECLINE_GIFT': {
      const p = state.proposals.find((x) => x.id === action.proposalId);
      if (!p) fail('NO_PROPOSAL', '제안을 찾을 수 없습니다');
      if (p!.toSeat !== action.seat) fail('NOT_RECIPIENT', '기증 대상자만 거절할 수 있습니다');
      if (p!.status !== 'PENDING') fail('PROPOSAL_CLOSED', '이미 처리된 제안입니다');
      p!.status = 'DECLINED';
      pushLog(state, 'DECLINE_GIFT', `${state.players[action.seat].nickname} 기증 거절`, action.seat, { proposalId: p!.id });
      return state;
    }

    case 'END_TRADE_PHASE': {
      if (state.phase !== 'TRADE') fail('PHASE', '거래 단계가 아닙니다');
      if (action.seat !== state.turnSeat) fail('NOT_TURN', '현재 플레이어만 종료할 수 있습니다');
      expireOpenProposals(state);
      // Move remaining revealed cards into current player's pendingPlant
      const cur = state.players[state.turnSeat];
      cur.pendingPlant.push(...state.revealed);
      state.revealed = [];
      pushLog(state, 'END_TRADE', '거래 단계 종료', action.seat);
      if (anyPendingPlant(state)) {
        state.phase = 'PLANT_PENDING';
      } else {
        autoDrawAndEndTurn(state);
      }
      return state;
    }

    // ── INQUIRIES ─────────────────────────────────────────────────────
    case 'ASK_HAS_BEAN':
    case 'ASK_BEAN_COUNT': {
      if (action.toSeat === action.seat) fail('SELF', '자기 자신에게 질의할 수 없습니다');
      const kind = action.type === 'ASK_HAS_BEAN' ? ('HAS_BEAN' as const) : ('BEAN_COUNT' as const);
      const q = {
        id: makeId(state),
        fromSeat: action.seat,
        toSeat: action.toSeat,
        kind,
        bean: action.bean,
      };
      state.inquiries.push(q);
      const verb = kind === 'HAS_BEAN' ? '보유 여부' : '보유 개수';
      pushLog(
        state,
        'INQUIRY',
        `${state.players[action.seat].nickname} → ${state.players[action.toSeat].nickname}: ${beanName(action.bean)} ${verb} 질의`,
        action.seat,
        { inquiryId: q.id },
      );
      return state;
    }

    case 'ANSWER_INQUIRY': {
      const q = state.inquiries.find((x) => x.id === action.inquiryId);
      if (!q) fail('NO_INQUIRY', '질의를 찾을 수 없습니다');
      if (q!.toSeat !== action.seat) fail('NOT_RECIPIENT', '질의 수신자만 답변할 수 있습니다');
      if (q!.answer) fail('ALREADY_ANSWERED', '이미 답변한 질의입니다');
      q!.answer = { value: action.value, at: Date.now() };
      const answerStr =
        q!.kind === 'BEAN_COUNT'
          ? `${action.value}장`
          : action.value
            ? '있음'
            : '없음';
      pushLog(
        state,
        'ANSWER',
        `${state.players[action.seat].nickname}: ${beanName(q!.bean)} → ${answerStr}`,
        action.seat,
        { inquiryId: q!.id, value: action.value },
      );
      return state;
    }

    // ── PLANT_PENDING ─────────────────────────────────────────────────
    case 'PLANT_PENDING': {
      if (state.phase !== 'PLANT_PENDING') fail('PHASE', 'pending 심기 단계가 아닙니다');
      const p = state.players[action.seat];
      if (action.cardIdx < 0 || action.cardIdx >= p.pendingPlant.length)
        fail('CARD_OOB', '심을 카드 인덱스가 잘못되었습니다');
      const bean = p.pendingPlant[action.cardIdx];
      plantOnce(p, bean, action.fieldIdx);
      p.pendingPlant.splice(action.cardIdx, 1);
      pushLog(state, 'PLANT_PENDING', `${p.nickname}이(가) ${beanName(bean)}을(를) ${action.fieldIdx + 1}번 밭에 심음`, action.seat, { bean });
      if (!anyPendingPlant(state)) autoDrawAndEndTurn(state);
      return state;
    }

    // ── DRAW ──────────────────────────────────────────────────────────
    case 'DRAW_THREE': {
      if (state.phase !== 'DRAW') fail('PHASE', '뽑기 단계가 아닙니다');
      if (action.seat !== state.turnSeat) fail('NOT_TURN', '내 차례가 아닙니다');
      const p = state.players[action.seat];
      for (let i = 0; i < 3; i++) {
        const c = drawOne(state);
        if (state.phase === 'FINISHED') return state;
        if (c == null) break;
        p.hand.push(c);
      }
      pushLog(state, 'DRAW', `${p.nickname} 카드 보충`, action.seat);
      // End turn
      state.turnSeat = (state.turnSeat + 1) % state.players.length;
      state.phase = 'PLANT_1';
      state.plantedFrontThisTurn = false;
      expireOpenProposals(state);
      return state;
    }

    // ── ANYTIME ───────────────────────────────────────────────────────
    case 'HARVEST': {
      applyHarvest(state, action.seat, action.fieldIdx);
      return state;
    }

    case 'BUY_THIRD_FIELD': {
      if (!canBuyThirdField(state.variant)) fail('VARIANT', '이 룰에서는 3호 콩밭을 구입할 수 없습니다');
      const p = state.players[action.seat];
      if (p.thirdFieldBought) fail('ALREADY_BOUGHT', '이미 3호 콩밭을 구입했습니다');
      if (p.coins < THIRD_FIELD_COST) fail('NO_COINS', '코인이 부족합니다');
      if (p.fields.length >= 3) fail('FIELD_FULL', '이미 3개의 콩밭이 있습니다');
      p.coins -= THIRD_FIELD_COST;
      p.fields.push({ bean: null, count: 0 });
      p.thirdFieldBought = true;
      pushLog(state, 'BUY_3F', `${p.nickname} 3호 콩밭 구입`, action.seat);
      return state;
    }
  }

  fail('UNKNOWN', `알 수 없는 액션: ${(action as { type: string }).type}`);
  return state;
}

// ───────────────────────── trade helpers ─────────────────────────

function validateProposerCards(
  state: GameState,
  seat: number,
  cards: CardId[],
  source: 'hand' | 'revealed' | 'mixed',
): void {
  if (cards.length === 0) fail('EMPTY', '제안 카드가 비어있습니다');
  if (seat !== state.turnSeat && source !== 'hand') {
    fail('SOURCE', '현재 플레이어가 아니면 손 카드만 사용 가능합니다');
  }
  const hand = state.players[seat].hand;
  if (source === 'hand') {
    if (!containsMulti(hand, cards)) fail('GIVE_MISSING', '손에 그 카드가 없습니다');
    return;
  }
  if (source === 'revealed') {
    if (!containsMulti(state.revealed, cards)) fail('GIVE_MISSING', '공개 카드에 그 카드가 없습니다');
    return;
  }
  const pool = [...hand, ...state.revealed];
  if (!containsMulti(pool, cards)) fail('GIVE_MISSING', '손/공개 카드에 그 카드가 없습니다');
}

function tryCommitIfBothAccepted(state: GameState, p: Proposal): void {
  if (p.status !== 'PENDING') return;
  if (!p.acceptedBy.includes(p.fromSeat)) return;
  if (!p.acceptedBy.includes(p.toSeat)) return;
  if (p.kind === 'GIFT') {
    commitGift(state, p);
  } else {
    if (p.give.length === 0 && p.want.length === 0) return; // no-op trade
    commitTrade(state, p);
  }
  p.status = 'ACCEPTED';
  cancelOtherProposals(state, p.id);
  const giveStr = p.give.length ? p.give.map(beanName).join(', ') : '없음';
  const wantStr = p.want.length ? p.want.map(beanName).join(', ') : '없음';
  if (p.kind === 'GIFT') {
    pushLog(
      state,
      'COMMIT_GIFT',
      `기증 성사: ${state.players[p.fromSeat].nickname} → ${state.players[p.toSeat].nickname} (${giveStr})`,
      undefined,
      { proposalId: p.id },
    );
  } else {
    pushLog(
      state,
      'COMMIT_TRADE',
      `거래 성사: ${state.players[p.fromSeat].nickname} (${giveStr}) ↔ ${state.players[p.toSeat].nickname} (${wantStr})`,
      undefined,
      { proposalId: p.id },
    );
  }
}

function commitTrade(state: GameState, p: Proposal): void {
  removeFromPool(state, p.fromSeat, p.give, p.giveSource);
  const takerSource: 'hand' | 'mixed' = p.toSeat === state.turnSeat ? 'mixed' : 'hand';
  removeFromPool(state, p.toSeat, p.want, takerSource);
  state.players[p.fromSeat].pendingPlant.push(...p.want);
  state.players[p.toSeat].pendingPlant.push(...p.give);
}

function commitGift(state: GameState, p: Proposal): void {
  removeFromPool(state, p.fromSeat, p.give, p.giveSource);
  state.players[p.toSeat].pendingPlant.push(...p.give);
}

function removeFromPool(
  state: GameState,
  seat: number,
  cards: CardId[],
  source: 'hand' | 'revealed' | 'mixed',
): void {
  const hand = state.players[seat].hand;
  if (source === 'hand') {
    if (!takeMulti(hand, cards)) fail('GIVE_MISSING', '카드가 부족합니다');
    return;
  }
  if (source === 'revealed') {
    if (!takeMulti(state.revealed, cards)) fail('GIVE_MISSING', '공개 카드 부족');
    return;
  }
  for (const c of cards) {
    if (takeOne(state.revealed, c)) continue;
    if (takeOne(hand, c)) continue;
    fail('GIVE_MISSING', '카드가 부족합니다');
  }
}

function cancelOtherProposals(state: GameState, exceptId: string): void {
  for (const p of state.proposals) {
    if (p.id === exceptId) continue;
    if (p.status === 'PENDING') p.status = 'EXPIRED';
  }
}

// ───────────────────────── scoring ─────────────────────────

export type Score = {
  seat: number;
  id: string;
  nickname: string;
  coins: number;
  handLeft: number;
};

export function score(state: GameState): Score[] {
  return state.players.map((p, i) => ({
    seat: i,
    id: p.id,
    nickname: p.nickname,
    coins: p.coins,
    handLeft: p.hand.length,
  }));
}

import type { Action } from '../game/actions';
import { BEAN_BY_ID, coinsForHarvest, type BeanId } from '../game/beans';
import { canHarvest } from '../game/rules';
import type { FieldState, Proposal } from '../game/types';
import type { PlayerView } from '../game/view';
import {
  beanMarketValue,
  bestPlantGain,
  fieldValue,
  plantSequenceGain,
  remainingByBean,
  type RemainingInfo,
} from './value';

const ACCEPT_THRESHOLD = 0;
const COUNTER_FLOOR = -1.0;
const OFFER_THRESHOLD = 0.6;
const SECOND_PLANT_THRESHOLD = 0.3;
const BUY_FIELD_COIN_FLOOR = 6;

type SelfPlayer = PlayerView['players'][number] & { hand: BeanId[]; pendingPlant: BeanId[] };

function getSelf(view: PlayerView, seat: number): SelfPlayer | null {
  const self = view.players.find((p) => p.seat === seat);
  if (!self || !self.hand || !self.pendingPlant) return null;
  return self as SelfPlayer;
}

/** Top-level: pick one action for `botSeat` given the current view, or null if it should pass. */
export function pickBotAction(view: PlayerView, botSeat: number): Action | null {
  if (view.phase === 'FINISHED') return null;
  const self = getSelf(view, botSeat);
  if (!self) return null;

  // 1) Inquiries directed at me
  const q = view.inquiries.find((x) => x.toSeat === botSeat && !x.answer);
  if (q) {
    const count = self.hand.filter((c) => c === q.bean).length;
    const value = q.kind === 'HAS_BEAN' ? count > 0 : count;
    return { type: 'ANSWER_INQUIRY', seat: botSeat, inquiryId: q.id, value };
  }

  // 2) Open proposals involving me (handle oldest first for determinism)
  if (view.phase === 'TRADE') {
    const involving = view.proposals.filter(
      (p) =>
        p.status === 'PENDING' &&
        (p.fromSeat === botSeat || p.toSeat === botSeat),
    );
    for (const p of involving) {
      const act = respondToProposal(view, botSeat, p);
      if (act) return act;
    }
  }

  // 3) PLANT_PENDING is distributed — any player with pending cards must plant
  if (view.phase === 'PLANT_PENDING' && self.pendingPlant.length > 0) {
    return plantPendingAction(view, botSeat, self);
  }

  // 4) My turn
  if (view.turnSeat === botSeat) {
    return turnAction(view, botSeat, self);
  }

  // 4) Non-current bot in TRADE: maybe make an offer
  if (view.phase === 'TRADE') {
    return maybeOfferToCurrent(view, botSeat, self);
  }

  return null;
}

// ─────────────────────── per-phase ───────────────────────

function turnAction(view: PlayerView, botSeat: number, self: SelfPlayer): Action | null {
  switch (view.phase) {
    case 'PLANT_1':
      return plantPhaseAction(view, botSeat, self);
    case 'REVEAL':
      return { type: 'REVEAL_TWO', seat: botSeat };
    case 'TRADE':
      return tradePhaseTurnAction(view, botSeat, self);
    case 'PLANT_PENDING':
      return plantPendingAction(view, botSeat, self);
    case 'DRAW':
      return { type: 'DRAW_THREE', seat: botSeat };
    default:
      return null;
  }
}

function plantPhaseAction(view: PlayerView, botSeat: number, self: SelfPlayer): Action | null {
  // Consider opportunistic harvest first
  const harvest = maxTierHarvest(self, botSeat);
  if (harvest) return harvest;

  const info = remainingByBean(view);
  if (!view.plantedFrontThisTurn) {
    if (self.hand.length === 0) {
      // engine no-ops; pick any field
      return { type: 'PLANT_HAND_FRONT', seat: botSeat, fieldIdx: 0 };
    }
    const card = self.hand[0];
    const target = findCompatibleField(self.fields, card);
    if (target === null) {
      // Must harvest a mismatched field before planting forced front
      const sacrificeIdx = pickSacrificeField(self.fields, card, info);
      if (sacrificeIdx !== null && canHarvest({ fields: self.fields }, sacrificeIdx)) {
        return { type: 'HARVEST', seat: botSeat, fieldIdx: sacrificeIdx };
      }
      // No harvestable mismatch (e.g., all 1-count blocked). Fall back to field 0 — engine will fail; signal pass.
      return null;
    }
    return { type: 'PLANT_HAND_FRONT', seat: botSeat, fieldIdx: target };
  }

  // Second-plant decision — only plant into a compatible slot
  if (self.hand.length === 0) {
    return { type: 'SKIP_SECOND_PLANT', seat: botSeat };
  }
  const card = self.hand[0];
  const target = findCompatibleField(self.fields, card);
  if (target === null) {
    return { type: 'SKIP_SECOND_PLANT', seat: botSeat };
  }
  const { gain } = bestPlantGain(card, self.fields, info);
  if (gain >= SECOND_PLANT_THRESHOLD) {
    return { type: 'PLANT_HAND_SECOND', seat: botSeat, fieldIdx: target };
  }
  return { type: 'SKIP_SECOND_PLANT', seat: botSeat };
}

function tradePhaseTurnAction(view: PlayerView, botSeat: number, self: SelfPlayer): Action | null {
  const harvest = maxTierHarvest(self, botSeat);
  if (harvest) return harvest;

  const buy = maybeBuyThirdField(view, botSeat, self);
  if (buy) return buy;

  // If I have an outstanding proposal, wait for the recipient to act
  const hasMyPending = view.proposals.some(
    (p) => p.fromSeat === botSeat && p.status === 'PENDING',
  );
  if (hasMyPending) return null;

  const off = tryOfferRevealed(view, botSeat, self);
  if (off) return off;

  return { type: 'END_TRADE_PHASE', seat: botSeat };
}

function plantPendingAction(view: PlayerView, botSeat: number, self: SelfPlayer): Action | null {
  if (self.pendingPlant.length === 0) return null;
  // Find a pending card with a plantable slot
  for (let i = 0; i < self.pendingPlant.length; i++) {
    const card = self.pendingPlant[i];
    const fit = findCompatibleField(self.fields, card);
    if (fit !== null) {
      return { type: 'PLANT_PENDING', seat: botSeat, cardIdx: i, fieldIdx: fit };
    }
  }
  // No fit — harvest the least valuable field
  const info = remainingByBean(view);
  let worstIdx: number | null = null;
  let worstVal = Infinity;
  for (let i = 0; i < self.fields.length; i++) {
    const f = self.fields[i];
    if (f.bean === null || f.count === 0) continue;
    if (!canHarvest({ fields: self.fields }, i)) continue;
    const v = fieldValue(f, info);
    if (v < worstVal) {
      worstVal = v;
      worstIdx = i;
    }
  }
  if (worstIdx !== null) {
    return { type: 'HARVEST', seat: botSeat, fieldIdx: worstIdx };
  }
  return null;
}

// ─────────────────────── proposal handling ───────────────────────

function respondToProposal(view: PlayerView, botSeat: number, p: Proposal): Action | null {
  if (p.acceptedBy.includes(botSeat)) return null;

  if (p.kind === 'GIFT') {
    if (p.toSeat !== botSeat) return null;
    if (p.give.length === 0) return null; // still being composed
    const dRecv = evaluateReceiveCards(view, botSeat, p.give);
    if (dRecv >= -0.5) {
      return { type: 'ACCEPT_GIFT', seat: botSeat, proposalId: p.id };
    }
    return { type: 'DECLINE_GIFT', seat: botSeat, proposalId: p.id };
  }

  // Bot is recipient and `want` is unspecified — propose what we're willing to
  // give in exchange. This unblocks the negotiation so the human can see a
  // concrete counter-offer instead of staring at an empty side.
  if (p.toSeat === botSeat && p.want.length === 0 && p.give.length > 0) {
    const offer = pickOfferForReceive(view, botSeat, p.give);
    if (offer.length > 0) {
      return {
        type: 'SET_PROPOSAL_WANT',
        seat: botSeat,
        proposalId: p.id,
        cards: offer,
      };
    }
    return { type: 'DECLINE_PROPOSAL', seat: botSeat, proposalId: p.id };
  }

  // While the proposer hasn't finalized (still composing give), don't respond.
  // The proposer signals "this is final" by clicking ACCEPT_PROPOSAL.
  if (p.toSeat === botSeat && !p.acceptedBy.includes(p.fromSeat)) {
    return null;
  }
  if (p.give.length === 0 || p.want.length === 0) {
    return null; // empty proposals — wait for the other side to fill in
  }

  const myReceive = p.fromSeat === botSeat ? p.want : p.give;
  const myGive = p.fromSeat === botSeat ? p.give : p.want;
  const delta =
    evaluateReceiveCards(view, botSeat, myReceive) -
    evaluateGiveCards(view, botSeat, myGive);

  if (delta >= ACCEPT_THRESHOLD) {
    return { type: 'ACCEPT_PROPOSAL', seat: botSeat, proposalId: p.id };
  }

  if (p.toSeat === botSeat) {
    if (delta > COUNTER_FLOOR && p.depth < 4) {
      const counter = buildCounter(view, botSeat, p);
      if (counter) return counter;
    }
    return { type: 'DECLINE_PROPOSAL', seat: botSeat, proposalId: p.id };
  }

  // Bot is proposer of a stale unaccepted proposal — give up
  return { type: 'CANCEL_PROPOSAL', seat: botSeat, proposalId: p.id };
}

function pickOfferForReceive(
  view: PlayerView,
  botSeat: number,
  receiveCards: BeanId[],
): BeanId[] {
  const self = getSelf(view, botSeat);
  if (!self || self.hand.length === 0) return [];
  const recvValue = evaluateReceiveCards(view, botSeat, receiveCards);
  if (recvValue <= 0.2) return []; // not worth any counter-offer

  // Rank hand cards by how cheap they are to part with
  const indexed = self.hand
    .map((c) => ({ card: c, loss: evaluateGiveCards(view, botSeat, [c]) }))
    .sort((a, b) => a.loss - b.loss);

  const offer: BeanId[] = [];
  let totalLoss = 0;
  for (const cand of indexed) {
    if (offer.length >= Math.max(1, receiveCards.length)) break;
    if (totalLoss + cand.loss > recvValue) break;
    offer.push(cand.card);
    totalLoss += cand.loss;
  }
  if (offer.length === 0 && indexed.length > 0) {
    offer.push(indexed[0].card); // give at least one cheapest card
  }
  return offer;
}

function buildCounter(view: PlayerView, botSeat: number, parent: Proposal): Action | null {
  const info = remainingByBean(view);
  const myReceive = parent.give;
  const myGive = parent.want;
  if (myGive.length <= 1) return null;
  // Drop the highest-market-value card from what I have to give
  let dropIdx = 0;
  let dropVal = -Infinity;
  for (let i = 0; i < myGive.length; i++) {
    const v = beanMarketValue(myGive[i], info);
    if (v > dropVal) {
      dropVal = v;
      dropIdx = i;
    }
  }
  const newGive = myGive.slice();
  newGive.splice(dropIdx, 1);
  if (newGive.length === 0) return null;
  return {
    type: 'COUNTER_TRADE',
    seat: botSeat,
    parentId: parent.id,
    give: newGive,
    want: myReceive,
  };
}

// ─────────────────────── proactive offers ───────────────────────

function tryOfferRevealed(
  view: PlayerView,
  botSeat: number,
  self: SelfPlayer,
): Action | null {
  if (view.revealed.length === 0) return null;
  const offered = offeredCardsThisPhase(view, botSeat);
  const info = remainingByBean(view);
  for (const card of view.revealed) {
    if (offered.has(card)) continue;
    const { gain } = bestPlantGain(card, self.fields, info);
    if (gain >= 0) continue; // useful — keep it
    const target = findGiftRecipient(view, botSeat, card);
    if (target !== null) {
      return {
        type: 'OFFER_GIFT',
        seat: botSeat,
        toSeat: target,
        give: [card],
        giveSource: 'revealed',
      };
    }
  }
  return null;
}

function offeredCardsThisPhase(view: PlayerView, botSeat: number): Set<BeanId> {
  const cards = new Set<BeanId>();
  for (const p of view.proposals) {
    if (p.fromSeat !== botSeat) continue;
    if (p.status === 'EXPIRED') continue;
    for (const c of p.give) cards.add(c);
  }
  return cards;
}

function maybeOfferToCurrent(
  view: PlayerView,
  botSeat: number,
  self: SelfPlayer,
): Action | null {
  // Cooldown: skip if I already have an open proposal or proposed twice this phase
  const myPending = view.proposals.filter(
    (p) => p.fromSeat === botSeat && p.status === 'PENDING',
  ).length;
  if (myPending > 0) return null;
  const myAttempts = view.proposals.filter(
    (p) => p.fromSeat === botSeat && p.toSeat === view.turnSeat,
  ).length;
  if (myAttempts >= 2) return null;

  const cur = view.players.find((p) => p.seat === view.turnSeat);
  if (!cur) return null;
  const info = remainingByBean(view);

  for (const revealed of view.revealed) {
    const { gain: gainRecv } = bestPlantGain(revealed, self.fields, info);
    if (gainRecv < OFFER_THRESHOLD) continue;
    for (const myCard of self.hand) {
      const myLoss = bestPlantGain(myCard, self.fields, info).gain;
      if (myLoss > 0.5) continue;
      const fitsThem = cur.fields.some(
        (f) =>
          (f.bean === myCard && f.count > 0) || f.bean === null || f.count === 0,
      );
      if (!fitsThem) continue;
      if (gainRecv - Math.max(0, myLoss) < OFFER_THRESHOLD) continue;
      return {
        type: 'PROPOSE_TRADE_TO_CURRENT',
        seat: botSeat,
        give: [myCard],
        want: [revealed],
      };
    }
  }
  return null;
}

function findGiftRecipient(view: PlayerView, fromSeat: number, card: BeanId): number | null {
  for (const p of view.players) {
    if (p.seat === fromSeat) continue;
    if (p.fields.some((f) => f.bean === card && f.count > 0)) return p.seat;
  }
  for (const p of view.players) {
    if (p.seat === fromSeat) continue;
    if (p.fields.some((f) => f.bean === null || f.count === 0)) return p.seat;
  }
  return null;
}

// ─────────────────────── evaluation helpers ───────────────────────

function evaluateReceiveCards(
  view: PlayerView,
  botSeat: number,
  cards: BeanId[],
): number {
  if (cards.length === 0) return 0;
  const self = getSelf(view, botSeat);
  if (!self) return 0;
  const info = remainingByBean(view);
  // Plant simulation can come out negative because EMPTY_FIELD_VALUE counts
  // the option cost of committing an empty field. But any non-junk card also
  // has trade/baseline value — take whichever is higher.
  const plantGain = plantSequenceGain(cards, self.fields, info);
  const baseline = cards.reduce((s, c) => s + beanMarketValue(c, info) * 0.5, 0);
  return Math.max(plantGain, baseline);
}

function evaluateGiveCards(
  view: PlayerView,
  botSeat: number,
  cards: BeanId[],
): number {
  if (cards.length === 0) return 0;
  const self = getSelf(view, botSeat);
  if (!self) return 0;
  const info = remainingByBean(view);
  // Value lost by giving = the larger of (a) what I'd realistically gain by
  // keeping & planting them, and (b) their baseline market value (since I
  // could trade them away for something else otherwise).
  const copy = self.fields.map((f) => ({ ...f }));
  let plantLoss = 0;
  for (const c of cards) {
    let bestIdx = -1;
    let bestGain = 0;
    for (let i = 0; i < copy.length; i++) {
      const f = copy[i];
      const fits = f.bean === null || f.count === 0 || f.bean === c;
      if (!fits) continue;
      const before = fieldValue(f, info);
      const after =
        f.bean === null || f.count === 0
          ? fieldValue({ bean: c, count: 1 }, info)
          : fieldValue({ bean: c, count: f.count + 1 }, info);
      const gain = after - before;
      if (gain > bestGain) {
        bestGain = gain;
        bestIdx = i;
      }
    }
    plantLoss += bestGain;
    if (bestIdx >= 0) {
      const f = copy[bestIdx];
      if (f.bean === null || f.count === 0) {
        copy[bestIdx] = { bean: c, count: 1 };
      } else {
        f.count++;
      }
    }
  }
  const baseline = cards.reduce((s, c) => s + beanMarketValue(c, info) * 0.5, 0);
  return Math.max(plantLoss, baseline);
}

// ─────────────────────── small utilities ───────────────────────

function maxTierHarvest(self: SelfPlayer, botSeat: number): Action | null {
  for (let i = 0; i < self.fields.length; i++) {
    const f = self.fields[i];
    if (f.bean === null || f.count === 0) continue;
    if (!canHarvest({ fields: self.fields }, i)) continue;
    const def = BEAN_BY_ID[f.bean];
    const maxNeeded = def.priceCard[def.priceCard.length - 1][0];
    const now = coinsForHarvest(f.bean, f.count);
    const maxCoins = def.priceCard[def.priceCard.length - 1][1];
    if (now >= maxCoins && f.count >= maxNeeded) {
      return { type: 'HARVEST', seat: botSeat, fieldIdx: i };
    }
  }
  return null;
}

function maybeBuyThirdField(
  view: PlayerView,
  botSeat: number,
  self: SelfPlayer,
): Action | null {
  if (view.variant === '3p') return null;
  if (self.fields.length >= 3) return null;
  if (self.thirdFieldBought) return null;
  if (self.coins < BUY_FIELD_COIN_FLOOR) return null;
  return { type: 'BUY_THIRD_FIELD', seat: botSeat };
}

function findCompatibleField(fields: FieldState[], card: BeanId): number | null {
  for (let i = 0; i < fields.length; i++) {
    if (fields[i].bean === card && fields[i].count > 0) return i;
  }
  for (let i = 0; i < fields.length; i++) {
    if (fields[i].bean === null || fields[i].count === 0) return i;
  }
  return null;
}

function pickSacrificeField(
  fields: FieldState[],
  card: BeanId,
  info: RemainingInfo,
): number | null {
  let bestIdx: number | null = null;
  let bestNet = -Infinity;
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    if (f.bean === null || f.count === 0) continue;
    if (f.bean === card) continue;
    if (!canHarvest({ fields }, i)) continue;
    const coins = coinsForHarvest(f.bean, f.count);
    const before = fieldValue(f, info);
    const net = coins - before;
    if (net > bestNet) {
      bestNet = net;
      bestIdx = i;
    }
  }
  return bestIdx;
}

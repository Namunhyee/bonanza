import type { BeanId } from './beans';
import type { CardId } from './types';

export type Action =
  // ─── Phase 1: planting from hand ─────────────────────────────────────
  | { type: 'PLANT_HAND_FRONT'; seat: number; fieldIdx: number }
  | { type: 'PLANT_HAND_SECOND'; seat: number; fieldIdx: number }
  | { type: 'SKIP_SECOND_PLANT'; seat: number }

  // ─── Phase 2: reveal & trade ─────────────────────────────────────────
  | { type: 'REVEAL_TWO'; seat: number }
  | {
      type: 'PROPOSE_TRADE';
      seat: number;             // current player
      toSeat: number;
      give: CardId[];
      want: CardId[];
      giveSource: 'hand' | 'revealed' | 'mixed';
    }
  | {
      type: 'PROPOSE_TRADE_TO_CURRENT';
      seat: number;             // any non-current player
      give: CardId[];           // from proposer's hand
      want: CardId[];           // wanted from current player's hand+revealed
    }
  | {
      type: 'COUNTER_TRADE';
      seat: number;             // the responder of a pending proposal
      parentId: string;
      give: CardId[];
      want: CardId[];
    }
  | { type: 'ACCEPT_PROPOSAL'; seat: number; proposalId: string }
  | { type: 'UNACCEPT_PROPOSAL'; seat: number; proposalId: string }
  | { type: 'DECLINE_PROPOSAL'; seat: number; proposalId: string }
  | { type: 'CANCEL_PROPOSAL'; seat: number; proposalId: string }
  | {
      type: 'SET_PROPOSAL_GIVE';
      seat: number;
      proposalId: string;
      cards: CardId[];
      source: 'hand' | 'revealed' | 'mixed';
    }
  | {
      type: 'SET_PROPOSAL_WANT';
      seat: number;
      proposalId: string;
      cards: CardId[];
    }
  | {
      type: 'OFFER_GIFT';
      seat: number;             // proposer (any seat)
      toSeat: number;
      give: CardId[];
      giveSource: 'hand' | 'revealed' | 'mixed';
    }
  | { type: 'ACCEPT_GIFT'; seat: number; proposalId: string }
  | { type: 'DECLINE_GIFT'; seat: number; proposalId: string }
  | { type: 'END_TRADE_PHASE'; seat: number }

  // ─── Inquiries (phase-agnostic) ──────────────────────────────────────
  | { type: 'ASK_HAS_BEAN'; seat: number; toSeat: number; bean: BeanId }
  | { type: 'ASK_BEAN_COUNT'; seat: number; toSeat: number; bean: BeanId }
  | { type: 'ANSWER_INQUIRY'; seat: number; inquiryId: string; value: boolean | number }

  // ─── Phase 3: plant pending ──────────────────────────────────────────
  | { type: 'PLANT_PENDING'; seat: number; cardIdx: number; fieldIdx: number }

  // ─── Phase 4: draw ───────────────────────────────────────────────────
  | { type: 'DRAW_THREE'; seat: number }

  // ─── Anytime ─────────────────────────────────────────────────────────
  | { type: 'HARVEST'; seat: number; fieldIdx: number }
  | { type: 'BUY_THIRD_FIELD'; seat: number };

export type ActionType = Action['type'];

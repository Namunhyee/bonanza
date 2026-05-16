import type { BeanId } from './beans';

export type Variant = '3p' | '4-5p';

export type Phase =
  | 'PLANT_1'
  | 'REVEAL'
  | 'TRADE'
  | 'PLANT_PENDING'
  | 'DRAW'
  | 'FINISHED';

/** A card in deck / discard / hand / field. */
export type CardId = BeanId;

export type FieldState = { bean: BeanId | null; count: number };

export type PlayerState = {
  id: string;
  nickname: string;
  hand: CardId[];                    // index 0 = front of hand (mandatory plant)
  fields: FieldState[];              // length 2 or 3
  coins: number;
  thirdFieldBought: boolean;
  /** Cards received from trade/gift this turn; must be planted before DRAW. */
  pendingPlant: CardId[];
};

export type Proposal = {
  id: string;
  fromSeat: number;
  toSeat: number;
  kind: 'TRADE' | 'GIFT';
  give: CardId[];                    // fromSeat's offer
  want: CardId[];                    // toSeat's offer (empty for GIFT)
  giveSource: 'hand' | 'revealed' | 'mixed';
  parentId?: string;
  depth: number;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'COUNTERED' | 'EXPIRED' | 'CANCELLED';
  /** Seats that have accepted the current state of the proposal. Both sides must be present to commit. */
  acceptedBy: number[];
};

export type Inquiry = {
  id: string;
  fromSeat: number;
  toSeat: number;
  kind: 'HAS_BEAN' | 'BEAN_COUNT';
  bean: BeanId;
  answer?: { value: boolean | number; at: number };
};

export type LogEntry = {
  seq: number;
  at: number;
  seat?: number;
  kind: string;
  message: string;
  meta?: Record<string, unknown>;
};

export type GameState = {
  variant: Variant;
  players: PlayerState[];
  deck: CardId[];                    // index 0 = top
  discard: CardId[];                 // graveyard
  deckCyclesUsed: number;
  turnSeat: number;
  phase: Phase;
  revealed: CardId[];                // 2 cards revealed in REVEAL phase
  proposals: Proposal[];
  inquiries: Inquiry[];
  log: LogEntry[];
  /** Set to true once player has planted the front card (mandatory) — second plant becomes optional. */
  plantedFrontThisTurn: boolean;
  seq: number;
  rng: number;
};

export const MAX_COUNTER_DEPTH = 5;

import type {
  CardId,
  FieldState,
  GameState,
  Inquiry,
  Phase,
  Proposal,
  Variant,
} from './types';

/** Per-player public view: hands of others are hidden (only count is shown). */
export type PlayerView = {
  variant: Variant;
  selfSeat: number;
  turnSeat: number;
  phase: Phase;
  deckSize: number;
  discardSize: number;
  deckCyclesUsed: number;
  revealed: CardId[];
  proposals: Proposal[];
  inquiries: Inquiry[];
  log: GameState['log'];
  plantedFrontThisTurn: boolean;
  players: Array<{
    seat: number;
    id: string;
    nickname: string;
    handCount: number;
    /** Visible only if seat === selfSeat */
    hand?: CardId[];
    fields: FieldState[];
    coins: number;
    pendingPlantCount: number;
    /** Pending plant cards visible only to owner */
    pendingPlant?: CardId[];
    thirdFieldBought: boolean;
  }>;
};

export function viewFor(state: GameState, selfId: string): PlayerView {
  const selfSeat = state.players.findIndex((p) => p.id === selfId);
  return {
    variant: state.variant,
    selfSeat,
    turnSeat: state.turnSeat,
    phase: state.phase,
    deckSize: state.deck.length,
    discardSize: state.discard.length,
    deckCyclesUsed: state.deckCyclesUsed,
    revealed: state.revealed.slice(),
    proposals: state.proposals.slice(),
    inquiries: state.inquiries.slice(),
    log: state.log.slice(-50),
    plantedFrontThisTurn: state.plantedFrontThisTurn,
    players: state.players.map((p, i) => ({
      seat: i,
      id: p.id,
      nickname: p.nickname,
      handCount: p.hand.length,
      hand: i === selfSeat ? p.hand.slice() : undefined,
      fields: p.fields.map((f) => ({ ...f })),
      coins: p.coins,
      pendingPlantCount: p.pendingPlant.length,
      pendingPlant: i === selfSeat ? p.pendingPlant.slice() : undefined,
      thirdFieldBought: p.thirdFieldBought,
    })),
  };
}

import { apply, GameError } from '../game/reducer';
import type { GameState } from '../game/types';
import { viewFor } from '../game/view';
import { isBotId } from '../bot';
import { pickBotAction } from '../bot/policy';

const SAFETY_LIMIT = 5000;

/**
 * Iteratively let bots act until none has a useful action.
 * Pure: takes a GameState and returns the advanced GameState. Caller persists.
 */
export function runBotsToStable(initial: GameState): GameState {
  let state = initial;
  let iter = 0;
  while (iter++ < SAFETY_LIMIT && state.phase !== 'FINISHED') {
    const botSeats: number[] = [];
    for (let i = 0; i < state.players.length; i++) {
      if (isBotId(state.players[i].id)) botSeats.push(i);
    }
    if (botSeats.length === 0) return state;

    const ordered = botSeats.slice().sort((a, b) => {
      if (a === state.turnSeat) return -1;
      if (b === state.turnSeat) return 1;
      return a - b;
    });

    let progressed = false;
    for (const seat of ordered) {
      const view = viewFor(state, state.players[seat].id);
      const action = pickBotAction(view, seat);
      if (!action) continue;
      try {
        state = apply(state, action);
        progressed = true;
        break;
      } catch (e) {
        if (e instanceof GameError) continue;
        throw e;
      }
    }
    if (!progressed) return state;
  }
  return state;
}

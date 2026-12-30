import { PHYSICS_DT } from '../../src/core/constants';
import type { MatchEvent } from '../../src/core/events';
import { NO_INPUT, input, type PlayerInput } from '../../src/core/input';
import { Match, type MatchOptions } from '../../src/core/match';
import type { Well } from '../../src/core/well';
import { WORLDS } from '../../src/core/worldData';

export function newMatch(options: Partial<MatchOptions> = {}): Match {
  return new Match({ mode: 'marathon', world: WORLDS[0]!, seed: 12, difficulty: 'hard', countdown: 0, ...options });
}

export function advance(match: Match, steps: number, controls: Readonly<PlayerInput> = NO_INPUT): MatchEvent[] {
  for (let i = 0; i < steps; i++) {
    match.step(PHYSICS_DT, controls);
  }
  return match.drainEvents();
}

export function press(match: Match, button: keyof PlayerInput): MatchEvent[] {
  advance(match, 1);
  return advance(match, 1, input({ [button]: true }));
}

export function ofType<T extends MatchEvent['type']>(
  events: readonly MatchEvent[],
  type: T,
): Extract<MatchEvent, { type: T }>[] {
  return events.filter((event): event is Extract<MatchEvent, { type: T }> => event.type === type);
}

export function primeTetris(well: Well, hole = 5): void {
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < well.board.width; x++) {
      well.board.set(x, y, x === hole ? null : 'G');
    }
  }
  well.active = { type: 'I', rotation: 1, x: hole - 2, y: 8 };
}

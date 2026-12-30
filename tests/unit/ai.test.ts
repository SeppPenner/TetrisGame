import { describe, expect, it } from 'vitest';
import { AiPlayer } from '../../src/core/ai';
import { PHYSICS_DT, SPRINT_LINES } from '../../src/core/constants';
import { NO_INPUT } from '../../src/core/input';
import { Rng } from '../../src/core/rng';
import { newMatch, ofType } from './helpers';

describe('AiPlayer', () => {
  it('uses the hold queue to complete four lines', () => {
    const match = newMatch();
    const well = match.player!;
    well.active = { type: 'O', rotation: 0, x: 3, y: 19 };
    well.hold = 'I';
    well.board.addGarbage(4, 9);
    match.drainEvents();
    match.setAutopilot(well.id, true);

    for (let step = 0; step < 120 && well.pieces === 0; step++) {
      match.step(PHYSICS_DT, NO_INPUT);
    }
    const events = match.drainEvents();
    expect(ofType(events, 'hold')).toEqual([{ type: 'hold', wellId: well.id, piece: 'O' }]);
    expect(ofType(events, 'clear')[0]?.info).toMatchObject({ lines: 4, perfect: true });
  });

  it('waits longer on easy and releases the controls without an active piece', () => {
    const well = newMatch().player!;
    const hard = new AiPlayer(new Rng(8), 'hard');
    const easy = new AiPlayer(new Rng(8), 'easy');
    const firstAction = (ai: AiPlayer): number => {
      for (let step = 0; step < 60; step++) {
        if (Object.values(ai.decide(well, PHYSICS_DT)).some(Boolean)) {
          return step;
        }
      }
      return Infinity;
    };
    expect(firstAction(hard)).toBeLessThan(firstAction(easy));
    well.active = null;
    expect(hard.decide(well, PHYSICS_DT)).toEqual(NO_INPUT);
  });

  it('survives beyond 1000 locks with moderate gravity', () => {
    // Keep gravity fixed to isolate endurance from marathon speed increases.
    const well = newMatch({ startLevel: 8 }).player!;
    const ai = new AiPlayer(new Rng(83), 'hard');
    for (let step = 0; step < 70_000 && well.pieces < 1001 && !well.toppedOut; step++) {
      well.level = 8;
      well.step(PHYSICS_DT, ai.decide(well, PHYSICS_DT));
      well.resolveEntry();
    }
    expect(well.toppedOut).toBe(false);
    expect(well.pieces).toBe(1001);
    expect(well.lines).toBeGreaterThan(300);
  }, 15_000);

  it.each([4, 12, 2026])('finishes a 40-line sprint on autopilot with seed %i', (seed) => {
    const match = newMatch({ mode: 'sprint', seed });
    match.setAutopilot(match.player!.id, true);
    for (let step = 0; step < 7200 && match.playing; step++) {
      match.step(PHYSICS_DT, NO_INPUT);
    }
    expect(match.phase).toBe('finished');
    expect(match.winnerId).toBe(match.player!.id);
    expect(match.player!.lines).toBeGreaterThanOrEqual(SPRINT_LINES);
    expect(match.time).toBeLessThan(60);
  });

  it.each(['easy', 'normal', 'hard'] as const)('finishes an autopilot battle against %s', (difficulty) => {
    const match = newMatch({ mode: 'battle', difficulty, seed: 91 });
    match.setAutopilot(match.player!.id, true);
    let attacks = 0;
    for (let step = 0; step < 36_000 && match.playing; step++) {
      match.step(PHYSICS_DT, NO_INPUT);
      attacks += ofType(match.drainEvents(), 'attack').length;
    }
    expect(attacks).toBeGreaterThan(0);
    expect(match.phase).toBe('finished');
    expect(match.winnerId).not.toBeNull();
    expect(match.wells.every((well) => well.finished)).toBe(true);
  }, 15_000);
});

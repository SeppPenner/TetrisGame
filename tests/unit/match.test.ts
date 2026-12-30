import { describe, expect, it, vi } from 'vitest';
import { BATTLE, COUNTDOWN_SECONDS, GARBAGE, PHYSICS_DT, SPRINT_LINES, TIMING } from '../../src/core/constants';
import { input, NO_INPUT } from '../../src/core/input';
import { pieceCells } from '../../src/core/pieces';
import { spawnPosition, type Well } from '../../src/core/well';
import { advance, newMatch, ofType, press, primeTetris } from './helpers';

const clearSteps = Math.round(TIMING.clearDelay / PHYSICS_DT);

function blockSpawn(well: Well): void {
  const piece = spawnPosition(well.next[0]!);
  const occupied = pieceCells(piece.type, piece.rotation)[0]!;
  well.board.set(piece.x + occupied.x, piece.y + occupied.y, 'G');
}

describe('match setup and clock', () => {
  it('announces 3, 2, 1, go on the fixed step and keeps playing time at zero until go', () => {
    const match = newMatch({ countdown: COUNTDOWN_SECONDS });
    expect(match.playing).toBe(false);
    expect(match.player!.active).toBeNull();
    expect(ofType(advance(match, 59), 'countdown').map(({ value }) => value)).toEqual([3]);
    expect(match.time).toBe(0);
    expect(ofType(advance(match, 1), 'countdown').map(({ value }) => value)).toEqual([2]);
    expect(ofType(advance(match, 60), 'countdown').map(({ value }) => value)).toEqual([1]);
    expect(match.time).toBe(0);
    const go = advance(match, 60);
    expect(go.map(({ type }) => type)).toEqual(['countdown', 'spawn']);
    expect(ofType(go, 'countdown')[0]?.value).toBe(0);
    expect(match.countdown).toBe(0);
    expect(match.playing).toBe(true);
    expect(match.time).toBe(0);
    advance(match, 1);
    expect(match.time).toBe(PHYSICS_DT);
  });

  it('remembers held action buttons from the countdown until they are released', () => {
    const match = newMatch({ countdown: PHYSICS_DT });
    const held = input({ hardDrop: true, rotateCw: true, hold: true });
    advance(match, 5, held);
    expect(match.player!.pieces).toBe(0);
    expect(match.player!.active!.rotation).toBe(0);
    expect(match.player!.hold).toBeNull();
    expect(ofType(press(match, 'hardDrop'), 'hardDrop')).toHaveLength(1);
  });

  it('starts immediately with a zero countdown and ignores invalid time steps', () => {
    const match = newMatch();
    expect(match.playing).toBe(true);
    expect(ofType(match.drainEvents(), 'countdown')).toEqual([{ type: 'countdown', value: 0 }]);
    match.step(-1, input({ hardDrop: true }));
    match.step(0, input({ hardDrop: true }));
    match.step(Infinity, input({ hardDrop: true }));
    expect(match.time).toBe(0);
    expect(match.player!.pieces).toBe(0);
    expect(newMatch({ countdown: Number.NaN }).countdown).toBe(COUNTDOWN_SECONDS);
  });

  it('runs demos without a human well and sets up identical battle bags', () => {
    const demo = newMatch({ mode: 'battle', demo: true });
    expect(demo.player).toBeUndefined();
    expect(demo.wells.map(({ id, isPlayer }) => [id, isPlayer])).toEqual([[0, false], [1, false]]);
    const [a, b] = demo.wells;
    expect(a!.active!.type).toBe(b!.active!.type);
    expect(a!.next).toEqual(b!.next);
    advance(demo, 120);
    expect(demo.wells.every((well) => well.pieces > 0)).toBe(true);
    const human = newMatch({ mode: 'battle' });
    expect(human.player).toBe(human.wells[0]);
    expect(human.wells[1]!.isPlayer).toBe(false);
  });

  it('replays the same seeded match and input trace deterministically', () => {
    const replay = (seed: number) => {
      const match = newMatch({ mode: 'battle', difficulty: 'normal', seed });
      const events = match.drainEvents();
      match.setAutopilot(-1, true);
      match.setAutopilot(match.player!.id, true);
      events.push(...advance(match, 600));
      match.setAutopilot(match.player!.id, false);
      events.push(...press(match, 'hold'), ...press(match, 'hardDrop'));
      return { events, next: match.wells.map(({ next }) => next), time: match.time };
    };
    expect(replay(5)).toEqual(replay(5));
    expect(replay(6)).not.toEqual(replay(5));
  });
});

describe('match finishes', () => {
  it.each(['marathon', 'sprint'] as const)('reports a blocked spawn as a loss in %s and freezes the result', (mode) => {
    const match = newMatch({ mode });
    const player = match.player!;
    blockSpawn(player);
    const events = press(match, 'hardDrop');
    expect(events.map(({ type }) => type)).toEqual(['hardDrop', 'lock', 'topOut', 'finish', 'matchOver']);
    expect(ofType(events, 'finish')).toEqual([{ type: 'finish', wellId: player.id, won: false, time: match.time }]);
    expect(player).toMatchObject({ toppedOut: true, finished: true, finishTime: match.time });
    expect(match.phase).toBe('finished');
    expect(match.winnerId).toBeNull();
    const snapshot = { pieces: player.pieces, score: player.score, time: match.time };
    match.setAutopilot(player.id, true);
    expect(player.autopilot).toBe(false);
    expect(advance(match, 100, input({ hardDrop: true }))).toEqual([]);
    expect({ pieces: player.pieces, score: player.score, time: match.time }).toEqual(snapshot);
  });

  it('locks out a piece entirely above the visible area and survives a partial lock', () => {
    const match = newMatch();
    const well = match.player!;
    well.active = { type: 'O', rotation: 0, x: 0, y: 18 };
    well.board.set(1, 18, 'G');
    press(match, 'hardDrop');
    expect(match.playing).toBe(true);
    well.active = { type: 'O', rotation: 0, x: 0, y: 20 };
    const events = press(match, 'hardDrop');
    expect(ofType(events, 'topOut')).toEqual([{ type: 'topOut', wellId: well.id }]);
    expect(match.phase).toBe('finished');
  });

  it('preserves a piece that clears a hidden row instead of locking out', () => {
    const match = newMatch();
    const well = match.player!;
    well.active = { type: 'I', rotation: 0, x: 0, y: 18 };
    well.board.set(0, 19, 'G');
    for (let x = 4; x < well.board.width; x++) {
      well.board.set(x, 20, 'G');
    }
    expect(ofType(press(match, 'hardDrop'), 'clear')[0]?.rows).toEqual([20]);
    expect(ofType(advance(match, clearSteps), 'topOut')).toHaveLength(0);
    expect(match.playing).toBe(true);
  });

  it('wins sprint on crossing 40 lines and records the last lock time', () => {
    const match = newMatch({ mode: 'sprint' });
    const player = match.player!;
    player.lines = SPRINT_LINES - 2;
    primeTetris(player);
    press(match, 'hardDrop');
    const lastLock = match.time;
    expect(player.lines).toBe(SPRINT_LINES + 2);
    expect(advance(match, clearSteps - 1)).toEqual([]);
    expect(match.playing).toBe(true);
    const events = advance(match, 1);
    expect(events).toEqual([{ type: 'finish', wellId: player.id, won: true, time: lastLock }, { type: 'matchOver' }]);
    expect(match.winnerId).toBe(player.id);
    expect(player.finishTime).toBe(lastLock);
    expect(player.board.isEmpty()).toBe(true);
    expect(player.active).toBeNull();
  });

  it('finishes both battle wells in order and identifies the last well standing', () => {
    const match = newMatch({ mode: 'battle' });
    const [player, opponent] = match.wells;
    blockSpawn(player!);
    const events = press(match, 'hardDrop');
    expect(match.winnerId).toBe(opponent!.id);
    expect(events.slice(-3)).toEqual([
      { type: 'finish', wellId: player!.id, won: false, time: match.time },
      { type: 'finish', wellId: opponent!.id, won: true, time: match.time },
      { type: 'matchOver' },
    ]);
    expect(match.wells.every((well) => well.finished && well.finishTime === match.time)).toBe(true);
  });

  it('treats a simultaneous battle top-out as a draw', () => {
    const match = newMatch({ mode: 'battle' });
    const [player, opponent] = match.wells as readonly [Well, Well];
    blockSpawn(player);
    blockSpawn(opponent);
    match.drainEvents();
    const step = opponent.step.bind(opponent);
    vi.spyOn(opponent, 'step').mockImplementationOnce((dt) => step(dt, input({ hardDrop: true })));
    const events = advance(match, 1, input({ hardDrop: true }));
    expect(ofType(events, 'topOut')).toHaveLength(2);
    expect(ofType(events, 'finish').map(({ won }) => won)).toEqual([false, false]);
    expect(events.at(-1)).toEqual({ type: 'matchOver' });
    expect(match.winnerId).toBeNull();
  });
});

describe('battle attacks', () => {
  it('cancels the sender queue, applies the remainder and raises the receiver at the next empty lock', () => {
    const match = newMatch({ mode: 'battle' });
    const [player, opponent] = match.wells as readonly [Well, Well];
    primeTetris(player);
    player.pendingGarbage = 12;
    const events = press(match, 'hardDrop');
    expect(ofType(events, 'attack')).toEqual([{ type: 'attack', fromId: player.id, toId: opponent.id, lines: 2 }]);
    expect(player.attackSent).toBe(2);
    expect(player.pendingGarbage).toBe(0);
    expect(opponent.pendingGarbage).toBe(2);
    expect(opponent.board.isEmpty()).toBe(true);
    const step = opponent.step.bind(opponent);
    vi.spyOn(opponent, 'step').mockImplementationOnce((dt) => step(dt, input({ hardDrop: true })));
    const applied = advance(match, 1, NO_INPUT);
    expect(ofType(applied, 'garbage')).toEqual([{ type: 'garbage', wellId: opponent.id, lines: 2 }]);
    expect(opponent.pendingGarbage).toBe(0);
    const holes = (y: number): number[] => Array.from({ length: opponent.board.width }, (_, x) => x)
      .filter((x) => opponent.board.get(x, y) === null);
    expect(holes(0)).toHaveLength(1);
    expect(holes(1)).toEqual(holes(0));
  });

  it('cancels simultaneous equal attacks regardless of well order', () => {
    const match = newMatch({ mode: 'battle' });
    const [player, opponent] = match.wells as readonly [Well, Well];
    primeTetris(player);
    primeTetris(opponent);
    match.drainEvents();
    const step = opponent.step.bind(opponent);
    vi.spyOn(opponent, 'step').mockImplementationOnce((dt) => step(dt, input({ hardDrop: true })));
    const events = advance(match, 1, input({ hardDrop: true }));
    expect(ofType(events, 'clear')).toHaveLength(2);
    expect(ofType(events, 'attack')).toHaveLength(0);
    expect(match.wells.map((well) => [well.pendingGarbage, well.attackSent])).toEqual([[0, 0], [0, 0]]);
  });

  it('limits garbage per entry and tops out when it pushes occupied cells beyond row 39', () => {
    const match = newMatch({ mode: 'battle' });
    const player = match.player!;
    player.pendingGarbage = GARBAGE.maxPerEntry + 3;
    const applied = press(match, 'hardDrop');
    expect(ofType(applied, 'garbage')[0]?.lines).toBe(GARBAGE.maxPerEntry);
    expect(player.pendingGarbage).toBe(3);
    player.board.set(0, player.board.height - 1, 'J');
    const overflow = press(match, 'hardDrop');
    expect(ofType(overflow, 'garbage')[0]?.lines).toBe(3);
    expect(ofType(overflow, 'topOut')[0]?.wellId).toBe(player.id);
    expect(match.winnerId).toBe(match.wells[1]!.id);
  });

  it('applies the same gravity escalation to both wells in long matches', () => {
    const match = newMatch({ mode: 'battle' });
    match.time = BATTLE.speedUpAfter - PHYSICS_DT;
    const events = advance(match, 1);
    expect(ofType(events, 'levelUp')).toEqual([
      { type: 'levelUp', wellId: 0, level: 2 },
      { type: 'levelUp', wellId: 1, level: 2 },
    ]);
    expect(match.wells.map(({ level }) => level)).toEqual([2, 2]);
  });
});

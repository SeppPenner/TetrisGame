import { describe, expect, it } from 'vitest';
import { BOARD, PHYSICS_DT, SCORE, TIMING } from '../../src/core/constants';
import { input } from '../../src/core/input';
import type { Spin } from '../../src/core/scoring';
import { advance, newMatch, ofType, press, primeTetris } from './helpers';

const clearSteps = Math.round(TIMING.clearDelay / PHYSICS_DT);
const lockSteps = Math.round(TIMING.lockDelay / PHYSICS_DT);

describe('well controls and movement', () => {
  it('spawns in the hidden rows with a five-piece queue and a floor ghost', () => {
    const match = newMatch();
    const well = match.player!;
    expect(well.active).toMatchObject({ rotation: 0, x: BOARD.spawnX });
    expect(well.next).toHaveLength(BOARD.nextCount);
    expect(well.ghostY).toBeLessThan(0);
    expect(well.fall).toBe(0);
    expect(ofType(match.drainEvents(), 'spawn')).toEqual([{ type: 'spawn', wellId: well.id, piece: well.active!.type }]);
  });

  it('shifts on the first step, waits for DAS, then repeats on ARR', () => {
    const match = newMatch();
    const well = match.player!;
    const x = well.active!.x;
    const right = input({ right: true });
    expect(ofType(advance(match, 1, right), 'move')).toHaveLength(1);
    expect(well.active!.x).toBe(x + 1);
    const dasSteps = Math.round(TIMING.das / PHYSICS_DT);
    expect(ofType(advance(match, dasSteps - 1, right), 'move')).toHaveLength(0);
    expect(ofType(advance(match, 1, right), 'move')).toHaveLength(1);
    expect(ofType(advance(match, 2, right), 'move')).toHaveLength(0);
    expect(ofType(advance(match, 1, right), 'move')).toHaveLength(1);
    expect(well.active!.x).toBe(x + 3);
    advance(match, 60, right);
    expect(ofType(advance(match, 20, right), 'move')).toHaveLength(0);
  });

  it('uses the last pressed direction when both are held and shifts on reversal', () => {
    const match = newMatch();
    const well = match.player!;
    const x = well.active!.x;
    expect(ofType(advance(match, 1, input({ left: true, right: true })), 'move')).toHaveLength(0);
    advance(match, 1, input({ left: true }));
    expect(well.active!.x).toBe(x - 1);
    advance(match, 1, input({ left: true, right: true }));
    expect(well.active!.x).toBe(x);
    advance(match, 1, input({ left: true }));
    expect(well.active!.x).toBe(x - 1);
  });

  it('uses SRS wall and floor kicks, and only rotates once per press', () => {
    const match = newMatch();
    const well = match.player!;
    well.active = { type: 'T', rotation: 1, x: -1, y: 7 };
    const ccw = input({ rotateCcw: true });
    expect(ofType(advance(match, 3, ccw), 'rotate')).toHaveLength(1);
    expect(well.active).toEqual({ type: 'T', rotation: 0, x: 0, y: 7 });

    well.active = { type: 'T', rotation: 0, x: 4, y: -1 };
    expect(ofType(press(match, 'rotateCw'), 'rotate')).toHaveLength(1);
    expect(well.active).toEqual({ type: 'T', rotation: 1, x: 3, y: 0 });

    well.active = { type: 'I', rotation: 1, x: -2, y: 4 };
    expect(ofType(press(match, 'rotateCcw'), 'rotate')).toHaveLength(1);
    expect(well.active).toEqual({ type: 'I', rotation: 0, x: 0, y: 4 });
  });

  it('leaves the piece in place when every rotation kick is blocked', () => {
    const match = newMatch();
    const well = match.player!;
    well.active = { type: 'T', rotation: 0, x: 3, y: 5 };
    for (const [x, y] of [[4, 5], [3, 5], [3, 7], [4, 3]]) {
      well.board.set(x!, y!, 'Z');
    }
    expect(ofType(press(match, 'rotateCw'), 'rotate')).toHaveLength(0);
    expect(well.active).toEqual({ type: 'T', rotation: 0, x: 3, y: 5 });
  });

  it('holds once per piece, consumes preview once and swaps at spawn rotation', () => {
    const match = newMatch();
    const well = match.player!;
    const first = well.active!.type;
    const [second, third, fourth] = well.next;
    press(match, 'rotateCw');
    const events = press(match, 'hold');
    expect(events.map(({ type }) => type)).toEqual(['hold', 'spawn']);
    expect(well.hold).toBe(first);
    expect(well.active).toMatchObject({ type: second, rotation: 0, x: BOARD.spawnX });
    expect(well.next[0]).toBe(third);
    expect(well.canHold).toBe(false);
    expect(ofType(advance(match, 10, input({ hold: true })), 'hold')).toHaveLength(0);
    expect(ofType(press(match, 'hold'), 'hold')).toHaveLength(0);
    press(match, 'hardDrop');
    expect(well.canHold).toBe(true);
    expect(well.active!.type).toBe(third);
    press(match, 'hold');
    expect(well.hold).toBe(third);
    expect(well.active).toMatchObject({ type: first, rotation: 0 });
    expect(well.next[0]).toBe(fourth);
    expect(well.next).toHaveLength(5);
  });
});

describe('well drops and locking', () => {
  it('uses fractional gravity and awards soft drop points per cell', () => {
    const match = newMatch();
    const well = match.player!;
    const start = well.active!.y;
    advance(match, 30);
    expect(well.active!.y).toBe(start);
    expect(well.fall).toBeCloseTo(0.5);
    advance(match, 30);
    expect(well.active!.y).toBe(start - 1);
    expect(well.fall).toBeCloseTo(0);
    const events = advance(match, 6, input({ softDrop: true }));
    expect(well.active!.y).toBe(start - 3);
    expect(well.score).toBe(2 * SCORE.softDrop);
    expect(ofType(events, 'softDrop')).toHaveLength(2);
  });

  it('hard-drops to the ghost, awards distance points and requires release between drops', () => {
    const match = newMatch();
    const well = match.player!;
    const start = well.active!.y;
    const oldGhost = well.ghostY!;
    const events = press(match, 'hardDrop');
    expect(events.map(({ type }) => type)).toEqual(['hardDrop', 'lock', 'spawn']);
    const drop = ofType(events, 'hardDrop')[0]!;
    expect(drop.distance).toBe(start - oldGhost);
    expect(drop.cells).toEqual(ofType(events, 'lock')[0]!.cells);
    expect(drop.cells.every(({ x, y }) => well.board.get(x, y) === drop.piece)).toBe(true);
    expect(well.score).toBe(drop.distance * SCORE.hardDrop);
    advance(match, 10, input({ hardDrop: true }));
    expect(well.pieces).toBe(1);
    press(match, 'hardDrop');
    expect(well.pieces).toBe(2);
  });

  it.each([
    [0, 0],
    [12, 0.01],
  ])('waits 0.5 seconds after gravity contacts the floor with %i ticks of prior fall', (leadIn, groundedOnLanding) => {
    const match = newMatch();
    const well = match.player!;
    well.active = { type: 'O', rotation: 0, x: 3, y: 0 };
    advance(match, leadIn);
    advance(match, 3, input({ softDrop: true }));
    expect(well.active!.y).toBe(-1);
    expect(ofType(advance(match, lockSteps - 1), 'lock')).toHaveLength(0);
    match.step(PHYSICS_DT - groundedOnLanding);
    expect(ofType(match.drainEvents(), 'lock')).toHaveLength(1);
  });

  it('locks at 0.5 seconds and grants no more than 15 grounded movement resets', () => {
    const match = newMatch();
    const well = match.player!;
    well.active = { type: 'O', rotation: 0, x: 3, y: -1 };
    advance(match, lockSteps - 1);
    expect(well.pieces).toBe(0);
    for (let reset = 0; reset < TIMING.lockResets; reset++) {
      advance(match, 1, input(reset % 2 === 0 ? { left: true } : { right: true }));
      advance(match, lockSteps - 2);
      expect(well.pieces).toBe(0);
    }
    const last = advance(match, 1, input({ right: true }));
    expect(ofType(last, 'lock')).toHaveLength(1);
    expect(well.pieces).toBe(1);
  });
});

describe('well clears', () => {
  it('captures clear colors before removal and animates before the next spawn', () => {
    const match = newMatch({ startLevel: 5 });
    const well = match.player!;
    well.lines = 8;
    primeTetris(well);
    const events = press(match, 'hardDrop');
    expect(events.map(({ type }) => type)).toEqual(['hardDrop', 'lock', 'clear', 'levelUp']);
    const clear = ofType(events, 'clear')[0]!;
    expect(clear.rows).toEqual([0, 1, 2, 3]);
    expect(clear.colors).toEqual(Array.from({ length: 4 }, () =>
      ['G', 'G', 'G', 'G', 'G', 'I', 'G', 'G', 'G', 'G']));
    expect(clear.info).toEqual({ lines: 4, perfect: true, spin: 'none', backToBack: false, combo: 0 });
    expect(clear.points).toBe((800 + 2000) * 5);
    expect(well.clearingRows).toEqual(clear.rows);
    expect(well.level).toBe(6);
    expect(well.lines).toBe(12);
    expect(well.tetrises).toBe(1);
    expect(well.active).toBeNull();
    expect(well.ghostY).toBeNull();

    expect(advance(match, clearSteps - 1)).toEqual([]);
    expect(well.board.fullRows()).toEqual(clear.rows);
    expect(well.clearProgress).toBeCloseTo(1 - 1 / clearSteps);
    expect(ofType(advance(match, 1), 'spawn')).toHaveLength(1);
    expect(well.clearProgress).toBe(0);
    expect(well.clearingRows).toEqual([]);
    expect(well.board.isEmpty()).toBe(true);
    expect(well.active).not.toBeNull();
  });

  it('preserves back-to-back over empty locks, breaks it on ordinary clears and tracks combos', () => {
    const match = newMatch();
    const well = match.player!;
    primeTetris(well);
    expect(ofType(press(match, 'hardDrop'), 'clear')[0]?.info.backToBack).toBe(false);
    advance(match, clearSteps);
    primeTetris(well);
    const second = ofType(press(match, 'hardDrop'), 'clear')[0]!;
    expect(second.info).toMatchObject({ backToBack: true, combo: 1 });
    expect(well.maxCombo).toBe(1);
    advance(match, clearSteps);

    well.active = { type: 'O', rotation: 0, x: 3, y: 8 };
    expect(ofType(press(match, 'hardDrop'), 'clear')).toHaveLength(0);
    expect(well.combo).toBe(-1);
    expect(well.backToBack).toBe(true);

    for (let x = 0; x < well.board.width; x++) {
      well.board.set(x, 0, x < 4 ? null : 'G');
    }
    well.active = { type: 'I', rotation: 0, x: 0, y: 7 };
    expect(ofType(press(match, 'hardDrop'), 'clear')[0]?.info).toMatchObject({ combo: 0, perfect: false, backToBack: false });
    expect(well.backToBack).toBe(false);
  });

  it.each([
    ['full', [[3, 2], [5, 2], [3, 0]]],
    ['mini', [[3, 2], [5, 0], [3, 0]]],
  ] as const)('scores a %s zero-line T-spin after rotation and a zero-distance hard drop', (spin, corners) => {
    const match = newMatch();
    const well = match.player!;
    well.active = { type: 'T', rotation: 3, x: 3, y: 0 };
    for (const [x, y] of corners) {
      well.board.set(x, y, 'G');
    }
    expect(ofType(press(match, 'rotateCw'), 'rotate')[0]?.spin).toBe(spin);
    const events = press(match, 'hardDrop');
    const clear = ofType(events, 'clear')[0]!;
    expect(ofType(events, 'hardDrop')[0]?.distance).toBe(0);
    expect(clear).toMatchObject({ rows: [], colors: [], info: { lines: 0, spin, combo: -1 } });
    expect(clear.points).toBe(spin === 'full' ? 400 : 100);
    expect(well.tSpins).toBe(1);
    expect(well.clearingRows).toEqual([]);
  });

  it('promotes a mini to full when SRS succeeds on the fifth kick', () => {
    const match = newMatch();
    const well = match.player!;
    well.active = { type: 'T', rotation: 0, x: 3, y: 2 };
    for (const [x, y] of [[4, 2], [3, 4], [2, 2], [2, 0]]) {
      well.board.set(x!, y!, 'G');
    }
    const spin: Spin | undefined = ofType(press(match, 'rotateCw'), 'rotate')[0]?.spin;
    expect(well.active).toEqual({ type: 'T', rotation: 1, x: 2, y: 0 });
    expect(spin).toBe('full');
    expect(ofType(press(match, 'hardDrop'), 'clear')[0]?.info.spin).toBe('full');
  });

  it('awards a back-to-back T-spin single and preserves the chain through the delay', () => {
    const match = newMatch();
    const well = match.player!;
    primeTetris(well);
    press(match, 'hardDrop');
    advance(match, clearSteps);
    well.active = { type: 'T', rotation: 3, x: 3, y: 0 };
    for (const [x, y] of [[3, 2], [5, 2], [3, 0]]) {
      well.board.set(x!, y!, 'G');
    }
    for (let x = 0; x < well.board.width; x++) {
      if (x < 3 || x > 5) {
        well.board.set(x, 1, 'G');
      }
    }
    press(match, 'rotateCw');
    const clear = ofType(press(match, 'hardDrop'), 'clear')[0]!;
    expect(clear).toMatchObject({
      rows: [1],
      info: { lines: 1, spin: 'full', perfect: false, backToBack: true, combo: 1 },
      points: 1250,
    });
    advance(match, clearSteps);
    expect(well.backToBack).toBe(true);
    expect(well.tSpins).toBe(1);
  });

  it('does not score a spin when it locks in three corners without a rotation', () => {
    const match = newMatch();
    const well = match.player!;
    well.active = { type: 'T', rotation: 0, x: 3, y: 0 };
    for (const [x, y] of [[3, 2], [5, 2], [3, 0]]) {
      well.board.set(x!, y!, 'G');
    }
    expect(ofType(press(match, 'hardDrop'), 'clear')).toHaveLength(0);
  });
});

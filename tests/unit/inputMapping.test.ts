import { describe, expect, it } from 'vitest';
import { NO_INPUT, type PlayerInput } from '../../src/core/input';
import { MOVEMENT_KEYS, STICK_THRESHOLD, inputFrom, pausePressed, type GamepadSnapshot } from '../../src/game/inputMapping';

const keys = (...codes: string[]): ReadonlySet<string> => new Set(codes);

function pad(axes: number[] = [], buttons: number[] = []): GamepadSnapshot {
  return {
    axes,
    buttons: Array.from({ length: 16 }, (_, index) => ({ pressed: buttons.includes(index), value: 0 })),
  };
}

describe('keyboard input', () => {
  const bindings: [keyof PlayerInput, ...string[]][] = [
    ['left', 'ArrowLeft', 'KeyA'], ['right', 'ArrowRight', 'KeyD'], ['softDrop', 'ArrowDown', 'KeyS'],
    ['hardDrop', 'Space'], ['rotateCw', 'ArrowUp', 'KeyX', 'KeyW'],
    ['rotateCcw', 'KeyZ', 'KeyY', 'ControlLeft', 'ControlRight'], ['hold', 'KeyC', 'ShiftLeft', 'ShiftRight'],
  ];

  it.each(bindings)('maps every %s code', (action, ...codes) => {
    for (const code of codes) {
      expect(inputFrom(keys(code))).toEqual({ ...NO_INPUT, [action]: true });
      expect(MOVEMENT_KEYS.has(code)).toBe(true);
    }
  });

  it('leaves simultaneous directions to the simulation and ignores shortcuts', () => {
    expect(inputFrom(keys('ArrowLeft', 'KeyD', 'Enter', 'KeyM', 'Escape'))).toEqual({ ...NO_INPUT, left: true, right: true });
    expect(inputFrom(keys())).toEqual(NO_INPUT);
  });
});

describe('gamepad input', () => {
  it('maps each relevant face, shoulder, d-pad and Start button', () => {
    const buttons: [number, keyof PlayerInput][] = [
      [0, 'rotateCw'], [1, 'rotateCcw'], [4, 'hold'], [5, 'hold'],
      [12, 'hardDrop'], [13, 'softDrop'], [14, 'left'], [15, 'right'],
    ];
    for (const [index, action] of buttons) {
      expect(inputFrom(keys(), [pad([], [index])])).toEqual({ ...NO_INPUT, [action]: true });
    }
    expect(pausePressed([pad(), pad([], [9])])).toBe(true);
    expect(pausePressed([pad([], [8])])).toBe(false);
    expect(inputFrom(keys(), [pad([], [9])])).toEqual(NO_INPUT);
  });

  it('maps both stick axes with a dead zone', () => {
    expect(inputFrom(keys(), [pad([-0.8, 0.9])])).toEqual({ ...NO_INPUT, left: true, softDrop: true });
    expect(inputFrom(keys(), [pad([0.6, -0.75])])).toEqual({ ...NO_INPUT, right: true, hardDrop: true });
    expect(inputFrom(keys(), [pad([STICK_THRESHOLD, -STICK_THRESHOLD])])).toEqual(NO_INPUT);
  });

  it('supports short button arrays and analog button values', () => {
    expect(inputFrom(keys(), [{ axes: [], buttons: [{ pressed: false, value: 0.8 }] }])).toEqual({ ...NO_INPUT, rotateCw: true });
    expect(inputFrom(keys(), [{ axes: [], buttons: [{ pressed: false, value: 0.5 }] }])).toEqual(NO_INPUT);
    expect(pausePressed([])).toBe(false);
  });
});

describe('touch input', () => {
  it('merges held actions across all input sources', () => {
    expect(inputFrom(keys('Space', 'KeyD'), [pad([], [4]), pad([], [1])], { left: true, right: false, softDrop: true, rotateCw: true })).toEqual({
      left: true, right: true, hardDrop: true, softDrop: true, hold: true, rotateCcw: true, rotateCw: true,
    });
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { BOARD, PHYSICS_DT, TIMING } from '../../src/core/constants';
import { NO_INPUT, type PlayerInput } from '../../src/core/input';
import { Controls } from '../../src/game/controls';
import { advance, newMatch, ofType } from './helpers';

class Element extends EventTarget {
  readonly dataset: Record<string, string> = {};
  readonly classList = { toggle: vi.fn() };
  readonly appendChild = vi.fn();
}

function setup() {
  const win = Object.assign(new EventTarget(), { matchMedia: () => new EventTarget() });
  const doc = Object.assign(new EventTarget(), { createElement: () => new Element() });
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('HTMLElement', Element);
  vi.stubGlobal('navigator', { getGamepads: () => [{ connected: true, axes: [0, 0], buttons }] });
  const acceptsInput = vi.fn(() => true);
  const shortcut = vi.fn(() => true);
  const controls = new Controls(new Element() as unknown as HTMLElement, {
    acceptsInput, shortcut, onGesture: vi.fn(), onLeave: vi.fn(), onReturn: vi.fn(),
  });
  const key = (type: 'keydown' | 'keyup', code: string, ctrlKey = false, key = code) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { code, ctrlKey, key });
    win.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const tap = (code: string) => {
    key('keydown', code);
    key('keyup', code);
  };
  return { acceptsInput, buttons, controls, key, shortcut, tap };
}

afterEach(() => vi.unstubAllGlobals());

describe('controls between simulation steps', () => {
  it('accepts movement and drop with Ctrl down during play and leaves browser shortcuts alone', () => {
    const { acceptsInput, controls, key, shortcut } = setup();
    expect(key('keydown', 'ControlLeft', true)).toBe(true);
    expect(controls.read().rotateCcw).toBe(true);
    for (const code of ['ArrowLeft', 'KeyD', 'ArrowDown', 'Space']) {
      expect(key('keydown', code, true)).toBe(true);
    }
    expect(controls.read()).toEqual({ ...NO_INPUT, rotateCcw: true, left: true });
    expect(controls.read()).toEqual({ ...NO_INPUT, rotateCcw: true, left: true, right: true, softDrop: true });
    expect(controls.read()).toEqual({ ...NO_INPUT, rotateCcw: true, left: true, right: true, softDrop: true, hardDrop: true });
    for (const code of ['KeyR', 'KeyT', 'KeyW', 'KeyN', 'KeyL']) {
      expect(key('keydown', code, true)).toBe(false);
    }
    expect(key('keydown', 'KeyS', true, 'r')).toBe(false);
    expect(controls.read().rotateCw).toBe(false);
    expect(shortcut).not.toHaveBeenCalled();
    acceptsInput.mockReturnValue(false);
    expect(key('keydown', 'KeyS', true)).toBe(false);
  });

  it.each<[string, keyof PlayerInput]>([['KeyX', 'rotateCw'], ['Space', 'hardDrop']])(
    'delivers two %s taps as separate press edges',
    (code, action) => {
      const { controls, tap } = setup();
      tap(code);
      tap(code);
      expect(Array.from({ length: 4 }, () => controls.read()[action])).toEqual([true, false, true, false]);
    },
  );

  it.each([true, false])('places the shift on the correct side of the drop (drop first: %s)', (dropFirst) => {
    const { controls, key, tap } = setup();
    const match = newMatch({ seed: 14 });
    const well = match.player!;
    if (dropFirst) {
      tap('Space');
    }
    key('keydown', 'ArrowRight');
    if (!dropFirst) {
      tap('Space');
    }

    const first = advance(match, 1, controls.read());
    const drop = ofType(first, 'hardDrop')[0]!;
    expect(drop.cells.map(({ x }) => x)).toEqual(dropFirst ? [3, 4, 5, 6] : [4, 5, 6, 7]);
    expect(well.active!.x).toBe(BOARD.spawnX);
    expect(ofType(advance(match, 1, controls.read()), 'move')).toHaveLength(Number(dropFirst));
    expect(well.active!.x).toBe(BOARD.spawnX + Number(dropFirst));

    const dasSteps = Math.round(TIMING.das / PHYSICS_DT);
    for (let step = 0; step < dasSteps - (dropFirst ? 1 : 2); step++) {
      expect(ofType(advance(match, 1, controls.read()), 'move')).toHaveLength(0);
    }
    expect(ofType(advance(match, 1, controls.read()), 'move')).toHaveLength(1);
  });

  it('drains compatible presses together and preserves order across a repeated press', () => {
    const { controls, tap } = setup();
    for (const code of ['KeyC', 'KeyX', 'ArrowRight', 'Space', 'KeyC', 'KeyZ', 'ArrowLeft', 'Space']) {
      tap(code);
    }
    expect(controls.read()).toEqual({ ...NO_INPUT, hold: true, rotateCw: true, right: true, hardDrop: true });
    expect(controls.read()).toEqual(NO_INPUT);
    expect(controls.read()).toEqual({ ...NO_INPUT, hold: true, rotateCcw: true, left: true, hardDrop: true });
    expect(controls.read()).toEqual(NO_INPUT);
  });

  it('requires a fresh rotation or hold after an inactive screen', () => {
    const { acceptsInput, controls, key, tap } = setup();
    acceptsInput.mockReturnValue(false);
    key('keydown', 'KeyX');
    key('keydown', 'KeyC');
    acceptsInput.mockReturnValue(true);
    controls.reset();
    expect(controls.read()).toEqual(NO_INPUT);
    key('keyup', 'KeyX');
    key('keyup', 'KeyC');
    tap('KeyC');
    tap('KeyX');
    expect(controls.read()).toEqual({ ...NO_INPUT, rotateCw: true, hold: true });
  });

  it('keeps a direction held while a second binding is pressed and released', () => {
    const { controls, key, tap } = setup();
    key('keydown', 'ArrowLeft');
    controls.read();
    key('keydown', 'ArrowRight');
    const bothHeld = { ...NO_INPUT, left: true, right: true };
    expect(controls.read()).toEqual(bothHeld);
    tap('KeyD');
    expect(controls.read()).toEqual(bothHeld);
  });

  it('buffers gamepad presses and releases seen in polls between steps', () => {
    const { buttons, controls } = setup();
    for (const pressed of [true, false, true, false]) {
      buttons[0]!.pressed = pressed;
      controls.poll();
    }
    expect(Array.from({ length: 4 }, () => controls.read().rotateCw)).toEqual([true, false, true, false]);
  });
});

import type { PlayerInput } from '../core/input';

export const KEY_BINDINGS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  softDrop: ['ArrowDown', 'KeyS'],
  hardDrop: ['Space'],
  rotateCw: ['ArrowUp', 'KeyX', 'KeyW'],
  rotateCcw: ['KeyZ', 'KeyY', 'ControlLeft', 'ControlRight'],
  hold: ['KeyC', 'ShiftLeft', 'ShiftRight'],
} as const satisfies Record<keyof PlayerInput, readonly string[]>;

export const MOVEMENT_KEYS: ReadonlySet<string> = new Set(Object.values(KEY_BINDINGS).flat());

export interface GamepadSnapshot {
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

export type TouchState = Partial<PlayerInput>;

export const STICK_THRESHOLD = 0.45;

function pressed(pad: GamepadSnapshot, index: number): boolean {
  const button = pad.buttons[index];
  return button !== undefined && (button.pressed || button.value > 0.5);
}

export function pausePressed(pads: readonly GamepadSnapshot[]): boolean {
  return pads.some((pad) => pressed(pad, 9));
}

/** Each source reports held actions. The simulation owns repeat timing and button edges. */
export function inputFrom(
  keys: ReadonlySet<string>,
  pads: readonly GamepadSnapshot[] = [],
  touch: TouchState = {},
): PlayerInput {
  const held = (action: keyof PlayerInput): boolean =>
    touch[action] === true || KEY_BINDINGS[action].some((code) => keys.has(code));

  const padHas = (button: number, axis: number, direction: -1 | 1): boolean =>
    pads.some((pad) => pressed(pad, button) || (pad.axes[axis] ?? 0) * direction > STICK_THRESHOLD);

  return {
    left: held('left') || padHas(14, 0, -1),
    right: held('right') || padHas(15, 0, 1),
    softDrop: held('softDrop') || padHas(13, 1, 1),
    hardDrop: held('hardDrop') || padHas(12, 1, -1),
    rotateCw: held('rotateCw') || pads.some((pad) => pressed(pad, 0)),
    rotateCcw: held('rotateCcw') || pads.some((pad) => pressed(pad, 1)),
    hold: held('hold') || pads.some((pad) => pressed(pad, 4) || pressed(pad, 5)),
  };
}

/** Held controls for one simulation step. The well detects press edges. */
export interface PlayerInput {
  left: boolean;
  right: boolean;
  softDrop: boolean;
  hardDrop: boolean;
  rotateCw: boolean;
  rotateCcw: boolean;
  hold: boolean;
}

export const NO_INPUT: Readonly<PlayerInput> = Object.freeze({
  left: false,
  right: false,
  softDrop: false,
  hardDrop: false,
  rotateCw: false,
  rotateCcw: false,
  hold: false,
});

export function input(partial: Partial<PlayerInput> = {}): PlayerInput {
  return { ...NO_INPUT, ...partial };
}

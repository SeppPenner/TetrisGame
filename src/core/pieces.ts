export type PieceType = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
export type CellKind = PieceType | 'G';
export type Rotation = 0 | 1 | 2 | 3;

export interface Cell {
  x: number;
  y: number;
}

export const PIECE_TYPES: readonly PieceType[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

export const PIECE_COLORS: Readonly<Record<CellKind, string>> = {
  I: '#00f0f0',
  O: '#f0f000',
  T: '#a000f0',
  S: '#00f000',
  Z: '#f00000',
  J: '#0000f0',
  L: '#f0a000',
  G: '#808080',
};

function cells(...pairs: readonly (readonly [number, number])[]): readonly Cell[] {
  return pairs.map(([x, y]) => ({ x, y }));
}

function rotations(spawn: readonly Cell[], size: number): readonly (readonly Cell[])[] {
  const states = [spawn];
  for (let index = 1; index < 4; index++) {
    states.push(states[index - 1]!.map(({ x, y }) => ({ x: y, y: size - 1 - x })));
  }
  return states;
}

const square = cells([1, 1], [2, 1], [1, 2], [2, 2]);
const shapes: Readonly<Record<PieceType, readonly (readonly Cell[])[]>> = {
  I: rotations(cells([0, 2], [1, 2], [2, 2], [3, 2]), 4),
  O: [square, square, square, square],
  T: rotations(cells([0, 1], [1, 1], [2, 1], [1, 2]), 3),
  S: rotations(cells([0, 1], [1, 1], [1, 2], [2, 2]), 3),
  Z: rotations(cells([1, 1], [2, 1], [0, 2], [1, 2]), 3),
  J: rotations(cells([0, 1], [1, 1], [2, 1], [0, 2]), 3),
  L: rotations(cells([0, 1], [1, 1], [2, 1], [2, 2]), 3),
};

/** Offsets in the fixed SRS rotation box, with y increasing upwards. */
export function pieceCells(type: PieceType, rotation: Rotation): readonly Cell[] {
  return shapes[type][rotation]!;
}

type Transition = `${Rotation}${Rotation}`;
type KickTable = Readonly<Partial<Record<Transition, readonly Cell[]>>>;

const jlstzKicks: KickTable = {
  '01': cells([0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]),
  '10': cells([0, 0], [1, 0], [1, -1], [0, 2], [1, 2]),
  '12': cells([0, 0], [1, 0], [1, -1], [0, 2], [1, 2]),
  '21': cells([0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]),
  '23': cells([0, 0], [1, 0], [1, 1], [0, -2], [1, -2]),
  '32': cells([0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]),
  '30': cells([0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]),
  '03': cells([0, 0], [1, 0], [1, 1], [0, -2], [1, -2]),
};

const iKicks: KickTable = {
  '01': cells([0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]),
  '10': cells([0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]),
  '12': cells([0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]),
  '21': cells([0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]),
  '23': cells([0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]),
  '32': cells([0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]),
  '30': cells([0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]),
  '03': cells([0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]),
};

const noKick = cells([0, 0]);

export function kicks(type: PieceType, from: Rotation, to: Rotation): readonly Cell[] {
  if (type === 'O') {
    return noKick;
  }
  return (type === 'I' ? iKicks : jlstzKicks)[`${from}${to}`] ?? noKick;
}

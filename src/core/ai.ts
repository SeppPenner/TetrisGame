import { AI, BOARD, TIME_EPSILON } from './constants';
import { NO_INPUT, input, type PlayerInput } from './input';
import { kicks, pieceCells, type PieceType, type Rotation } from './pieces';
import type { Rng } from './rng';
import { spawnPosition, type ActivePiece, type Well } from './well';

export type Difficulty = 'easy' | 'normal' | 'hard';

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

type Maneuver = 'left' | 'right' | 'rotateCw' | 'rotateCcw' | 'softDrop';
type Button = Maneuver | 'hardDrop' | 'hold';

interface SearchNode extends ActivePiece {
  previous?: SearchNode;
  via?: Maneuver;
}

interface Field {
  rows: Uint16Array;
  top: number;
}

interface Placement {
  node: SearchNode;
  useHold: boolean;
  preview: PieceType;
  y: number;
  value: number;
}

const FULL_ROW = (1 << BOARD.width) - 1;
const ORIGIN_PADDING = 3;
const POSITION_STRIDE = BOARD.width + ORIGIN_PADDING;
const rotations: readonly Rotation[] = [0, 1, 2, 3];
const bitCounts = new Uint8Array(1 << (BOARD.width + 2));
for (let mask = 1; mask < bitCounts.length; mask++) {
  bitCounts[mask] = bitCounts[mask >> 1]! + (mask & 1);
}

function fits(field: Field, type: PieceType, rotation: Rotation, x: number, y: number): boolean {
  for (const cell of pieceCells(type, rotation)) {
    const column = x + cell.x;
    const row = y + cell.y;
    if (column < 0 || column >= BOARD.width || row < 0 || row >= BOARD.height ||
      (field.rows[row]! & (1 << column)) !== 0) {
      return false;
    }
  }
  return true;
}

function landing(field: Field, piece: ActivePiece): number {
  let y = Math.min(piece.y, field.top);
  while (fits(field, piece.type, piece.rotation, piece.x, y - 1)) {
    y--;
  }
  return y;
}

function positionKey(x: number, y: number, rotation: Rotation): number {
  // Rotation box origins may be negative even though all four cells are in bounds.
  return ((y + ORIGIN_PADDING) * POSITION_STRIDE + x + ORIGIN_PADDING) * rotations.length + rotation;
}

/** Search SRS paths from the current piece. Open rows above the stack collapse into one fall. */
function reachable(field: Field, start: ActivePiece): SearchNode[] {
  const nodes: SearchNode[] = [{ ...start }];
  const seen = new Uint8Array((BOARD.height + ORIGIN_PADDING) * POSITION_STRIDE * rotations.length);
  const enqueue = (previous: SearchNode, x: number, y: number, rotation: Rotation, via: Maneuver): void => {
    const key = positionKey(x, y, rotation);
    if (seen[key] === 0) {
      seen[key] = 1;
      nodes.push({ type: start.type, x, y, rotation, previous, via });
    }
  };
  seen[positionKey(start.x, start.y, start.rotation)] = 1;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    const { type, x, y, rotation } = node;
    for (const direction of [-1, 1] as const) {
      if (fits(field, type, rotation, x + direction, y)) {
        enqueue(node, x + direction, y, rotation, direction === -1 ? 'left' : 'right');
      }
      if (type !== 'O') {
        const turned = ((rotation + direction + 4) % 4) as Rotation;
        for (const kick of kicks(type, rotation, turned)) {
          if (fits(field, type, turned, x + kick.x, y + kick.y)) {
            enqueue(node, x + kick.x, y + kick.y, turned, direction === -1 ? 'rotateCcw' : 'rotateCw');
            break;
          }
        }
      }
    }
    const lower = Math.min(y - 1, field.top);
    if (field.top > 0 && fits(field, type, rotation, x, lower)) {
      enqueue(node, x, lower, rotation, 'softDrop');
    }
  }
  return nodes;
}

interface Played {
  top: number;
  lines: number;
  eroded: number;
  height: number;
}

/** Copies and packs row masks into a reusable buffer for candidate evaluation. */
function play(field: Field, piece: ActivePiece, y: number, rows: Uint16Array): Played {
  rows.set(field.rows);
  const cells = pieceCells(piece.type, piece.rotation);
  let top = field.top;
  let height = 0;
  for (const cell of cells) {
    const row = y + cell.y;
    rows[row] = rows[row]! | (1 << (piece.x + cell.x));
    top = Math.max(top, row + 1);
    height += row;
  }
  let target = 0;
  let eroded = 0;
  for (let row = 0; row < top; row++) {
    if (rows[row] === FULL_ROW) {
      for (const cell of cells) {
        eroded += Number(y + cell.y === row);
      }
    } else {
      rows[target++] = rows[row]!;
    }
  }
  rows.fill(0, target, top);
  return { top: target, lines: top - target, eroded, height: height / cells.length };
}

/** Dellacherie features, with extra weight on survival near the top and large clears. */
function evaluate(rows: Uint16Array, played: Played): number {
  let rowTransitions = 0;
  let columnTransitions = 0;
  let holes = 0;
  let above = 0;
  let previousRow = 0;
  let wells = 0;
  const depths = new Uint8Array(BOARD.width);
  for (let y = played.top - 1; y >= 0; y--) {
    const row = rows[y]!;
    const bordered = (row << 1) | (1 << (BOARD.width + 1)) | 1;
    rowTransitions += bitCounts[(bordered ^ (bordered >> 1)) & ((FULL_ROW << 1) | 1)]!;
    columnTransitions += bitCounts[row ^ previousRow]!;
    holes += bitCounts[above & ~row]!;
    above |= row;
    previousRow = row;
    let enclosed = (((row << 1) | 1) & ((row >> 1) | (1 << (BOARD.width - 1)))) & ~row;
    for (let x = 0; x < BOARD.width; x++, enclosed >>= 1) {
      depths[x] = (enclosed & 1) === 0 ? 0 : depths[x]! + 1;
      wells += depths[x]!;
    }
  }
  columnTransitions += bitCounts[FULL_ROW ^ previousRow]!;
  // Empty rows each have two wall transitions. The constant total cancels across candidates.
  rowTransitions -= 2 * played.top;
  const danger = Math.max(0, played.top - AI.dangerHeight);
  const attack = played.lines ** 2 / 4;
  const weights = AI.weights;
  return played.height * weights.landingHeight + played.lines * played.eroded * weights.erodedCells +
    rowTransitions * weights.rowTransitions + columnTransitions * weights.columnTransitions +
    holes * weights.holes + wells * weights.wells + danger ** 2 * weights.danger + attack * weights.attack;
}

function futureValue(field: Field, type: PieceType, scratch: Uint16Array): number {
  const spawn = spawnPosition(type);
  if (!fits(field, type, 0, spawn.x, spawn.y)) {
    return -Infinity;
  }
  let best = -Infinity;
  for (const rotation of (type === 'O' ? [0] as const : rotations)) {
    for (let x = -2; x < BOARD.width; x++) {
      if (fits(field, type, rotation, x, spawn.y)) {
        const piece = { ...spawn, x, rotation };
        best = Math.max(best, evaluate(scratch, play(field, piece, landing(field, piece), scratch)));
      }
    }
  }
  return best;
}

function placementKey(piece: ActivePiece, y: number): string {
  return pieceCells(piece.type, piece.rotation)
    .map((cell) => (y + cell.y) * BOARD.width + piece.x + cell.x).sort((a, b) => a - b).join(',');
}

/** Plans once per piece, then executes its path as ordinary button presses. */
export class AiPlayer {
  private readonly profile: typeof AI[Difficulty];
  private piece: ActivePiece | null = null;
  private path: SearchNode[] | null = null;
  private expectation: SearchNode | undefined;
  private useHold = false;
  private wait = 0;
  private lastButton: Button | null = null;

  constructor(private readonly rng: Rng, readonly difficulty: Difficulty) {
    this.profile = AI[difficulty];
  }

  reset(): void {
    this.piece = null;
    this.path = null;
    this.expectation = undefined;
    this.lastButton = null;
    this.wait = 0;
  }

  decide(well: Well, dt: number): PlayerInput {
    const active = well.active;
    if (!active) {
      this.reset();
      return NO_INPUT;
    }
    if (active !== this.piece) {
      this.piece = active;
      this.path = null;
      this.expectation = undefined;
      this.wait = this.profile.delay;
    }
    if (this.expectation) {
      if (active.x !== this.expectation.x || active.rotation !== this.expectation.rotation) {
        this.path = null;
      }
      this.expectation = undefined;
    }
    this.wait -= dt;
    if (this.wait > TIME_EPSILON) {
      this.lastButton = null;
      return NO_INPUT;
    }
    if (this.path === null) {
      const placement = this.choose(well, active);
      this.useHold = placement.useHold;
      this.path = [];
      for (let node = placement.node; node.previous; node = node.previous) {
        this.path.unshift(node);
      }
    }

    if (this.useHold) {
      return this.press('hold');
    }
    while (this.path[0]?.via === 'softDrop') {
      if (active.y > this.path[0].y) {
        this.lastButton = 'softDrop';
        return input({ softDrop: true });
      }
      this.path.shift();
    }
    const move = this.path[0];
    if (move?.via) {
      const controls = this.press(move.via);
      if (controls[move.via]) {
        this.expectation = move;
        this.path.shift();
      }
      return controls;
    }
    return this.press('hardDrop');
  }

  private press(button: Button): PlayerInput {
    if (this.lastButton === button) {
      this.lastButton = null;
      return NO_INPUT;
    }
    this.lastButton = button;
    this.wait = this.profile.interval;
    return input({ [button]: true });
  }

  private choose(well: Well, active: ActivePiece): Placement {
    const rows = Uint16Array.from({ length: well.board.height }, (_, y) => well.board.rowMask(y));
    let top = rows.length;
    while (top > 0 && rows[top - 1] === 0) {
      top--;
    }
    const field = { rows, top };
    const scratch = new Uint16Array(BOARD.height);
    const candidates: Placement[] = [];
    const consider = (start: ActivePiece, useHold: boolean, preview: PieceType): void => {
      if (!fits(field, start.type, start.rotation, start.x, start.y)) {
        return;
      }
      const positions = new Set<number>();
      const footprints = new Set<string>();
      for (const node of reachable(field, start)) {
        const y = landing(field, node);
        const position = positionKey(node.x, y, node.rotation);
        if (positions.has(position)) {
          continue;
        }
        positions.add(position);
        const key = placementKey(node, y);
        if (footprints.has(key)) {
          continue;
        }
        footprints.add(key);
        const played = play(field, node, y, scratch);
        let value = evaluate(scratch, played) + this.rng.next() * AI.tieNoise;
        if (this.profile.mistake > 0 && this.rng.next() < this.profile.mistake) {
          value += this.rng.range(-this.profile.noise, this.profile.noise);
        }
        candidates.push({ node, useHold, preview, y, value });
      }
    };
    const next = well.next[0]!;
    consider(active, false, next);
    if (this.profile.hold && well.canHold) {
      consider(spawnPosition(well.hold ?? next), true, well.hold === null ? well.next[1]! : next);
    }
    candidates.sort((a, b) => b.value - a.value);
    let best = candidates[0] ?? { node: active, useHold: false, preview: next, y: active.y, value: -Infinity };
    if (this.profile.lookahead > 0) {
      const future = new Uint16Array(BOARD.height);
      let bestValue = -Infinity;
      for (const candidate of candidates.slice(0, this.profile.lookahead)) {
        const played = play(field, candidate.node, candidate.y, scratch);
        const value = candidate.value + AI.lookaheadWeight * futureValue({ rows: scratch, top: played.top }, candidate.preview, future);
        if (value > bestValue) {
          best = candidate;
          bestValue = value;
        }
      }
    }
    return best;
  }
}

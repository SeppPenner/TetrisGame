import { Bag } from './bag';
import { Board } from './board';
import { BOARD, GARBAGE, LINES_PER_LEVEL, SCORE, SPRINT_LINES, TIME_EPSILON, TIMING } from './constants';
import type { EmitEvent } from './events';
import { NO_INPUT, type PlayerInput } from './input';
import type { MatchMode } from './modes';
import { kicks, pieceCells, type Cell, type PieceType, type Rotation } from './pieces';
import { garbageForClear, gravityForLevel, isDifficultClear, scoreForClear, type ClearInfo, type Spin } from './scoring';
import type { Rng } from './rng';

export interface ActivePiece {
  type: PieceType;
  rotation: Rotation;
  x: number;
  y: number;
}

export function spawnPosition(type: PieceType): ActivePiece {
  return { type, rotation: 0, x: BOARD.spawnX, y: type === 'I' ? BOARD.iSpawnY : BOARD.spawnY };
}

type Direction = -1 | 0 | 1;

export class Well {
  readonly board = new Board();
  active: ActivePiece | null = null;
  /** Smooth falling fraction towards the next row. */
  fall = 0;
  ghostY: number | null = null;
  hold: PieceType | null = null;
  canHold = true;
  next: readonly PieceType[];
  score = 0;
  lines = 0;
  level: number;
  combo = -1;
  backToBack = false;
  pieces = 0;
  tetrises = 0;
  tSpins = 0;
  maxCombo = 0;
  attackSent = 0;
  /** Rows stay on the board through the clear animation. */
  clearingRows: readonly number[] = [];
  clearProgress = 0;
  pendingGarbage = 0;
  toppedOut = false;
  finished = false;
  finishTime: number | null = null;
  autopilot = false;

  private readonly bag: Bag;
  private previous: Readonly<PlayerInput> = NO_INPUT;
  private horizontal: Direction = 0;
  private repeatIn: number = TIMING.das;
  private lockAge = 0;
  private lockResets = 0;
  private lowestY = Infinity;
  private lastKick: number | null = null;
  private entryPending = true;
  private allowGarbage = false;
  private lockOut = false;

  constructor(
    readonly id: number,
    readonly isPlayer: boolean,
    private readonly mode: MatchMode,
    private readonly startLevel: number,
    bagRng: Rng,
    private readonly garbageRng: Rng,
    private readonly emit: EmitEvent,
  ) {
    this.level = startLevel;
    this.bag = new Bag(bagRng);
    this.next = Array.from({ length: BOARD.nextCount }, () => this.bag.next());
  }

  /** Remembers held controls across the countdown without executing actions. */
  rememberInput(controls: PlayerInput): void {
    this.previous = { ...controls };
  }

  /** Advances the field, returning its outgoing attack before cancellation. */
  step(dt: number, controls: PlayerInput): number {
    if (this.finished || this.toppedOut || this.reachedSprintGoal) {
      return 0;
    }
    const previous = this.previous;
    this.rememberInput(controls);
    const horizontalMoves = this.horizontalMoves(dt, controls, previous);

    if (this.active === null) {
      this.advanceClear(dt);
      return 0;
    }

    if (controls.hold && !previous.hold && this.canHold) {
      this.swapHold();
    }
    if (this.active === null) {
      return 0;
    }

    const cw = controls.rotateCw && !previous.rotateCw;
    const ccw = controls.rotateCcw && !previous.rotateCcw;
    if (cw !== ccw) {
      this.rotate(cw ? 1 : -1);
    }
    const direction = Math.sign(horizontalMoves);
    for (let move = 0; move < Math.abs(horizontalMoves); move++) {
      if (!this.shift(direction)) {
        break;
      }
    }
    if (controls.hardDrop && !previous.hardDrop) {
      return this.hardDrop();
    }

    const groundedTime = this.gravity(dt, controls.softDrop);
    if (groundedTime !== null) {
      this.lockAge += groundedTime;
      if (this.lockAge + TIME_EPSILON >= TIMING.lockDelay) {
        return this.lock();
      }
    } else if (this.lockResets >= TIMING.lockResets) {
      this.lockAge += dt;
    }
    this.refreshGhost();
    return 0;
  }

  get reachedSprintGoal(): boolean {
    return this.mode === 'sprint' && this.lines >= SPRINT_LINES && this.clearingRows.length === 0;
  }

  /** Enters after both wells have acted, so simultaneous attacks are resolved first. */
  resolveEntry(): void {
    if (!this.entryPending || this.clearingRows.length > 0 || this.finished || this.toppedOut) {
      return;
    }
    this.entryPending = false;
    if (this.reachedSprintGoal) {
      return;
    }
    if (this.lockOut) {
      this.topOut();
      return;
    }
    const incoming = this.allowGarbage ? Math.min(this.pendingGarbage, GARBAGE.maxPerEntry) : 0;
    if (incoming > 0) {
      this.pendingGarbage -= incoming;
      const overflow = this.board.addGarbage(incoming, this.garbageRng.int(0, this.board.width - 1));
      this.emit({ type: 'garbage', wellId: this.id, lines: incoming });
      if (overflow) {
        this.topOut();
        return;
      }
    }
    this.canHold = true;
    this.spawn(this.takeNext());
  }

  /** Removes the scored rows once the clear animation or the match ends. */
  commitClear(): void {
    this.board.clearRows(this.clearingRows);
    this.clearingRows = [];
    this.clearProgress = 0;
  }

  private takeNext(): PieceType {
    const [piece, ...rest] = this.next;
    this.next = [...rest, this.bag.next()];
    return piece!;
  }

  private spawn(type: PieceType): void {
    const piece = spawnPosition(type);
    if (!this.board.fits(type, piece.rotation, piece.x, piece.y)) {
      this.topOut();
      return;
    }
    this.active = piece;
    this.fall = 0;
    this.lockAge = 0;
    this.lockResets = 0;
    this.lowestY = piece.y;
    this.lastKick = null;
    this.refreshGhost();
    this.emit({ type: 'spawn', wellId: this.id, piece: type });
  }

  private swapHold(): void {
    const stored = this.hold;
    this.hold = this.active!.type;
    this.canHold = false;
    this.emit({ type: 'hold', wellId: this.id, piece: this.hold });
    this.spawn(stored ?? this.takeNext());
  }

  private horizontalMoves(dt: number, controls: PlayerInput, previous: Readonly<PlayerInput>): number {
    let direction: Direction = this.horizontal;
    if (!controls.left || !controls.right) {
      direction = controls.left ? -1 : controls.right ? 1 : 0;
    } else if (previous.left !== previous.right) {
      direction = previous.left ? 1 : -1;
    }
    if (direction !== this.horizontal) {
      this.horizontal = direction;
      this.repeatIn = TIMING.das;
      return direction;
    }
    if (direction === 0) {
      return 0;
    }
    this.repeatIn -= dt;
    let moves = 0;
    while (this.repeatIn <= TIME_EPSILON) {
      moves += direction;
      this.repeatIn += TIMING.arr;
    }
    return moves;
  }

  private grounded(): boolean {
    const { type, rotation, x, y } = this.active!;
    return !this.board.fits(type, rotation, x, y - 1);
  }

  private resetLock(wasGrounded: boolean): void {
    if (wasGrounded && this.lockResets < TIMING.lockResets) {
      this.lockResets++;
      this.lockAge = 0;
    }
  }

  private shift(direction: number): boolean {
    const piece = this.active!;
    const x = piece.x + direction;
    if (!this.board.fits(piece.type, piece.rotation, x, piece.y)) {
      return false;
    }
    this.resetLock(this.grounded());
    piece.x = x;
    this.lastKick = null;
    this.emit({ type: 'move', wellId: this.id });
    return true;
  }

  private rotate(direction: -1 | 1): void {
    const piece = this.active!;
    const rotation = ((piece.rotation + direction + 4) % 4) as Rotation;
    const tests = kicks(piece.type, piece.rotation, rotation);
    for (let index = 0; index < tests.length; index++) {
      const offset = tests[index]!;
      const x = piece.x + offset.x;
      const y = piece.y + offset.y;
      if (this.board.fits(piece.type, rotation, x, y)) {
        this.resetLock(this.grounded());
        Object.assign(piece, { x, y, rotation });
        this.lastKick = index;
        this.emit({ type: 'rotate', wellId: this.id, spin: this.spin() });
        return;
      }
    }
  }

  /** Returns the time spent grounded this step, or null if still falling. */
  private gravity(dt: number, soft: boolean): number | null {
    const natural = gravityForLevel(this.level);
    const speed = soft ? Math.min(TIMING.maxGravity, natural * TIMING.softDropFactor) : natural;
    this.fall += dt * speed;
    let distance = 0;
    while (this.fall + TIME_EPSILON >= 1 && !this.grounded()) {
      this.active!.y--;
      this.fall = Math.max(0, this.fall - 1);
      distance++;
    }
    if (distance > 0) {
      this.lastKick = null;
      if (this.active!.y < this.lowestY) {
        this.lowestY = this.active!.y;
        this.lockAge = 0;
      }
      if (soft) {
        this.score += distance * SCORE.softDrop;
        this.emit({ type: 'softDrop', wellId: this.id });
      }
    }
    if (this.grounded()) {
      const groundedTime = distance > 0 ? this.fall / speed : dt;
      this.fall = 0;
      return groundedTime;
    }
    return null;
  }

  private landingY(): number {
    const { type, rotation, x, y } = this.active!;
    let landing = y;
    while (this.board.fits(type, rotation, x, landing - 1)) {
      landing--;
    }
    return landing;
  }

  private refreshGhost(): void {
    this.ghostY = this.landingY();
  }

  private hardDrop(): number {
    const piece = this.active!;
    const landing = this.landingY();
    const distance = piece.y - landing;
    piece.y = landing;
    if (distance > 0) {
      this.lastKick = null;
    }
    this.score += distance * SCORE.hardDrop;
    this.emit({ type: 'hardDrop', wellId: this.id, piece: piece.type, cells: this.activeCells(), distance });
    return this.lock();
  }

  private activeCells(): Cell[] {
    const { type, rotation, x, y } = this.active!;
    return pieceCells(type, rotation).map((cell) => ({ x: cell.x + x, y: cell.y + y }));
  }

  private spin(): Spin {
    const piece = this.active!;
    if (piece.type !== 'T' || this.lastKick === null) {
      return 'none';
    }
    const { x, y, rotation } = piece;
    const corners = [
      { x, y: y + 2 }, { x: x + 2, y: y + 2 }, { x: x + 2, y }, { x, y },
    ].map((cell) => !this.board.inBounds(cell.x, cell.y) || this.board.get(cell.x, cell.y) !== null);
    if (corners.filter(Boolean).length < 3) {
      return 'none';
    }
    return (corners[rotation] && corners[(rotation + 1) % 4]) || this.lastKick === 4 ? 'full' : 'mini';
  }

  private lock(): number {
    const { type } = this.active!;
    const cells = this.activeCells();
    const spin = this.spin();
    for (const cell of cells) {
      this.board.set(cell.x, cell.y, type);
    }
    this.pieces++;
    this.active = null;
    this.ghostY = null;
    this.fall = 0;
    this.emit({ type: 'lock', wellId: this.id, piece: type, cells });

    const rows = this.board.fullRows();
    this.entryPending = true;
    this.allowGarbage = rows.length === 0;
    this.lockOut = cells.every(({ y }) => {
      const removedBelow = rows.filter((row) => row < y).length;
      return !rows.includes(y) && y - removedBelow >= BOARD.visibleHeight;
    });
    return this.registerClear(rows, spin);
  }

  private registerClear(rows: number[], spin: Spin): number {
    const lines = rows.length;
    this.combo = lines > 0 ? this.combo + 1 : -1;
    if (lines === 0 && spin === 'none') {
      return 0;
    }
    const difficult = isDifficultClear(lines, spin);
    const info: ClearInfo = {
      lines,
      spin,
      perfect: lines > 0 && this.isPerfectClear(rows),
      backToBack: difficult && this.backToBack,
      combo: this.combo,
    };
    if (lines > 0) {
      this.backToBack = difficult;
      this.clearingRows = [...rows];
    }
    this.maxCombo = Math.max(this.combo, this.maxCombo);
    this.tetrises += Number(lines === 4);
    this.tSpins += Number(spin !== 'none');
    const points = scoreForClear(info, this.level);
    this.score += points;
    this.lines += lines;
    const colors = rows.map((row) => Array.from({ length: this.board.width }, (_, x) => this.board.get(x, row)));
    this.emit({ type: 'clear', wellId: this.id, rows, colors, info, points });
    const level = this.startLevel + Math.floor(this.lines / LINES_PER_LEVEL);
    if (this.mode === 'marathon' && level !== this.level) {
      this.level = level;
      this.emit({ type: 'levelUp', wellId: this.id, level });
    }
    return this.mode === 'battle' ? garbageForClear(info) : 0;
  }

  private isPerfectClear(rows: readonly number[]): boolean {
    const cleared = new Set(rows);
    for (let row = 0; row < this.board.height; row++) {
      if (this.board.rowMask(row) !== 0 && !cleared.has(row)) {
        return false;
      }
    }
    return true;
  }

  private advanceClear(dt: number): void {
    if (this.clearingRows.length > 0) {
      this.clearProgress += dt / TIMING.clearDelay;
      if (this.clearProgress >= 1 - TIME_EPSILON) {
        this.commitClear();
      }
    }
  }

  private topOut(): void {
    this.active = null;
    this.ghostY = null;
    this.fall = 0;
    this.toppedOut = true;
    this.emit({ type: 'topOut', wellId: this.id });
  }
}

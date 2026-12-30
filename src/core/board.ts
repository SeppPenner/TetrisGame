import { BOARD } from './constants';
import { pieceCells, type CellKind, type PieceType, type Rotation } from './pieces';

const FULL_ROW = (1 << BOARD.width) - 1;

/** Settled cells and their occupancy masks, indexed from the bottom. */
export class Board {
  readonly width = BOARD.width;
  readonly height = BOARD.height;
  private readonly cells: (CellKind | null)[] = Array.from({ length: BOARD.width * BOARD.height }, () => null);
  private readonly masks = new Uint16Array(BOARD.height);

  inBounds(x: number, y: number): boolean {
    return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  get(x: number, y: number): CellKind | null {
    return this.inBounds(x, y) ? this.cells[y * this.width + x]! : null;
  }

  set(x: number, y: number, kind: CellKind | null): void {
    if (!this.inBounds(x, y)) {
      return;
    }
    this.cells[y * this.width + x] = kind;
    const bit = 1 << x;
    this.masks[y] = kind === null ? this.masks[y]! & ~bit : this.masks[y]! | bit;
  }

  fits(type: PieceType, rotation: Rotation, x: number, y: number): boolean {
    for (const cell of pieceCells(type, rotation)) {
      const column = x + cell.x;
      const row = y + cell.y;
      if (!this.inBounds(column, row) || (this.masks[row]! & (1 << column)) !== 0) {
        return false;
      }
    }
    return true;
  }

  clone(): Board {
    const copy = new Board();
    for (let i = 0; i < this.cells.length; i++) {
      copy.cells[i] = this.cells[i]!;
    }
    copy.masks.set(this.masks);
    return copy;
  }

  rowMask(y: number): number {
    return this.masks[y] ?? 0;
  }

  fullRows(): number[] {
    const rows: number[] = [];
    for (let y = 0; y < this.height; y++) {
      if (this.masks[y] === FULL_ROW) {
        rows.push(y);
      }
    }
    return rows;
  }

  clearRows(rows: readonly number[]): void {
    if (rows.length === 0) {
      return;
    }
    const removed = new Set(rows);
    let target = 0;
    for (let source = 0; source < this.height; source++) {
      if (!removed.has(source)) {
        this.copyRow(source, target++);
      }
    }
    this.masks.fill(0, target);
    this.cells.fill(null, target * this.width);
  }

  /** Raises the stack and returns true if any occupied cells were pushed out. */
  addGarbage(count: number, hole: number): boolean {
    const rows = Math.min(this.height, Math.max(0, Math.trunc(count)));
    if (!(rows > 0) || !Number.isInteger(hole) || hole < 0 || hole >= this.width) {
      return false;
    }
    const overflow = this.masks.subarray(this.height - rows).some((mask) => mask !== 0);
    for (let y = this.height - 1; y >= rows; y--) {
      this.copyRow(y - rows, y);
    }
    for (let y = 0; y < rows; y++) {
      this.masks[y] = FULL_ROW ^ (1 << hole);
      this.cells.fill('G', y * this.width, (y + 1) * this.width);
      this.cells[y * this.width + hole] = null;
    }
    return overflow;
  }

  columnHeights(): number[] {
    const heights: number[] = Array.from({ length: this.width }, () => 0);
    for (let y = this.height - 1; y >= 0; y--) {
      const mask = this.masks[y]!;
      for (let x = 0; x < this.width; x++) {
        if (heights[x] === 0 && (mask & (1 << x)) !== 0) {
          heights[x] = y + 1;
        }
      }
    }
    return heights;
  }

  isEmpty(): boolean {
    return this.masks.every((mask) => mask === 0);
  }

  private copyRow(source: number, target: number): void {
    if (source !== target) {
      this.masks[target] = this.masks[source]!;
      this.cells.copyWithin(target * this.width, source * this.width, (source + 1) * this.width);
    }
  }
}

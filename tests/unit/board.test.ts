import { describe, expect, it } from 'vitest';
import { Board } from '../../src/core/board';

describe('Board', () => {
  it('provides a 10 by 40 well and rejects occupied or out-of-bounds cells', () => {
    const board = new Board();
    expect([board.width, board.height]).toEqual([10, 40]);
    expect(board.isEmpty()).toBe(true);
    expect(board.get(-1, 0)).toBeNull();
    expect(board.get(0, 40)).toBeNull();
    board.set(1, -1, 'I');
    board.set(2.5, 0, 'O');
    expect(board.isEmpty()).toBe(true);
    expect(board.fits('I', 1, -2, 0)).toBe(true);
    expect(board.fits('I', 1, -3, 0)).toBe(false);
    expect(board.fits('I', 1, 0, -1)).toBe(false);
    expect(board.fits('I', 1, 0, 37)).toBe(false);
    board.set(2, 0, 'Z');
    expect(board.fits('I', 1, 0, 0)).toBe(false);
    board.set(2, 0, null);
    expect(board.fits('I', 1, 0, 0)).toBe(true);
  });

  it('clones colors and occupancy independently', () => {
    const board = new Board();
    board.set(4, 17, 'S');
    const clone = board.clone();
    expect(clone.get(4, 17)).toBe('S');
    expect(clone.rowMask(17)).toBe(1 << 4);
    clone.set(4, 17, 'L');
    board.set(5, 17, 'T');
    expect(board.get(4, 17)).toBe('S');
    expect(clone.get(5, 17)).toBeNull();
  });

  it('compacts multiple nonadjacent full rows and preserves colors and heights', () => {
    const board = new Board();
    for (const y of [0, 2, 5]) {
      for (let x = 0; x < board.width; x++) {
        board.set(x, y, 'J');
      }
    }
    board.set(0, 1, 'T');
    board.set(1, 3, 'S');
    board.set(0, 7, 'Z');
    expect(board.fullRows()).toEqual([0, 2, 5]);
    board.clearRows([5, 2, 0, 2]);
    expect(board.fullRows()).toEqual([]);
    expect(board.get(0, 0)).toBe('T');
    expect(board.get(1, 1)).toBe('S');
    expect(board.get(0, 4)).toBe('Z');
    expect(board.columnHeights()).toEqual([5, 2, 0, 0, 0, 0, 0, 0, 0, 0]);
    board.clearRows([]);
    expect(board.rowMask(40)).toBe(0);
    expect(board.get(0, 4)).toBe('Z');
  });

  it('lifts the stack, fills aligned garbage rows and reports overflow', () => {
    const board = new Board();
    board.set(3, 0, 'Z');
    board.set(2, 39, 'L');
    expect(board.addGarbage(2, 6)).toBe(true);
    expect(board.get(3, 2)).toBe('Z');
    expect(board.get(2, 39)).toBeNull();
    expect(board.get(6, 0)).toBeNull();
    expect(board.get(6, 1)).toBeNull();
    expect(board.get(7, 0)).toBe('G');
    expect(board.fullRows()).toEqual([]);
    expect(board.addGarbage(0, 2)).toBe(false);
    expect(board.addGarbage(2, -1)).toBe(false);
    expect(board.addGarbage(1, 0)).toBe(false);
    expect(board.get(0, 0)).toBeNull();
    expect(board.get(6, 1)).toBeNull();
  });
});

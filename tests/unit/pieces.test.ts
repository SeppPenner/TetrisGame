import { describe, expect, it } from 'vitest';
import { kicks, PIECE_COLORS, PIECE_TYPES, pieceCells, type Rotation } from '../../src/core/pieces';

const rotations: readonly Rotation[] = [0, 1, 2, 3];

describe('SRS pieces', () => {
  it('has four unique integer offsets in every rotation box and a color for every kind', () => {
    for (const type of PIECE_TYPES) {
      for (const rotation of rotations) {
        const cells = pieceCells(type, rotation);
        const size = type === 'I' ? 4 : 3;
        expect(cells).toHaveLength(4);
        expect(new Set(cells.map(({ x, y }) => `${x},${y}`)).size).toBe(4);
        expect(cells.every(({ x, y }) => [x, y].every((v) => Number.isInteger(v) && v >= 0 && v < size))).toBe(true);
      }
      expect(PIECE_COLORS[type]).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(PIECE_COLORS.G).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('rotates clockwise in y-up coordinates around the correct pivots', () => {
    expect(pieceCells('T', 0)).toContainEqual({ x: 1, y: 2 });
    expect(pieceCells('T', 1)).toContainEqual({ x: 2, y: 1 });
    expect(pieceCells('T', 2)).toContainEqual({ x: 1, y: 0 });
    expect(pieceCells('T', 3)).toContainEqual({ x: 0, y: 1 });
    expect(pieceCells('I', 0).every(({ y }) => y === 2)).toBe(true);
    expect(pieceCells('I', 1).every(({ x }) => x === 2)).toBe(true);
    expect(pieceCells('I', 2).every(({ y }) => y === 1)).toBe(true);
    expect(pieceCells('I', 3).every(({ x }) => x === 1)).toBe(true);
    for (const rotation of rotations) {
      expect(pieceCells('O', rotation)).toEqual(pieceCells('O', 0));
    }
  });

  it('uses the ordered kick tables and reverses the signs for each reverse transition', () => {
    expect(kicks('T', 0, 1)).toEqual([
      { x: 0, y: 0 }, { x: -1, y: 0 }, { x: -1, y: 1 }, { x: 0, y: -2 }, { x: -1, y: -2 },
    ]);
    expect(kicks('I', 0, 1)).toEqual([
      { x: 0, y: 0 }, { x: -2, y: 0 }, { x: 1, y: 0 }, { x: -2, y: -1 }, { x: 1, y: 2 },
    ]);
    for (const type of ['I', 'J', 'S'] as const) {
      for (const from of rotations) {
        const to = rotations[(from + 1) % rotations.length]!;
        const reverse = kicks(type, to, from);
        expect(reverse).toHaveLength(5);
        expect(kicks(type, from, to).map(({ x, y }) => ({ x: 0 - x, y: 0 - y }))).toEqual(reverse);
      }
    }
    expect(kicks('O', 0, 1)).toEqual([{ x: 0, y: 0 }]);
    expect(kicks('T', 0, 2)).toEqual([{ x: 0, y: 0 }]);
  });
});

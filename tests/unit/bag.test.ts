import { describe, expect, it } from 'vitest';
import { Bag } from '../../src/core/bag';
import { PIECE_TYPES } from '../../src/core/pieces';
import { Rng } from '../../src/core/rng';

describe('seven-bag', () => {
  it('draws each piece once in every bag, in a seed-dependent order', () => {
    const draw = (seed: number) => {
      const bag = new Bag(new Rng(seed));
      return Array.from({ length: 140 }, () => bag.next());
    };
    const draws = draw(12);
    const types = [...PIECE_TYPES].sort();
    for (let i = 0; i < draws.length; i += types.length) {
      expect(draws.slice(i, i + types.length).sort()).toEqual(types);
    }
    expect(draw(12)).toEqual(draws);
    expect(draw(18)).not.toEqual(draws);
  });
});

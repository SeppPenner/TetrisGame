import { describe, expect, it } from 'vitest';
import { DIFFICULTIES } from '../../src/core/ai';
import { NO_INPUT, input } from '../../src/core/input';
import { MATCH_MODES } from '../../src/core/modes';
import { WORLDS } from '../../src/core/worldData';
import { newMatch } from './helpers';

describe('match settings', () => {
  it('exposes all options in menu order and accepts both world definitions', () => {
    expect(MATCH_MODES).toEqual(['marathon', 'sprint', 'battle']);
    expect(DIFFICULTIES).toEqual(['easy', 'normal', 'hard']);
    expect(WORLDS.map(({ id }) => id)).toEqual(['sky-islands', 'neon-harbor']);
    for (const world of WORLDS) {
      expect(newMatch({ world }).world).toBe(world);
    }
  });

  it('applies the selected level to marathon and starts the other modes at level one', () => {
    expect(newMatch({ startLevel: 10 }).player!.level).toBe(10);
    expect(newMatch({ startLevel: 99 }).startLevel).toBe(15);
    expect(newMatch({ startLevel: -2 }).startLevel).toBe(1);
    expect(newMatch({ startLevel: Number.NaN }).startLevel).toBe(1);
    for (const mode of ['sprint', 'battle'] as const) {
      expect(newMatch({ mode, startLevel: 10 }).startLevel).toBe(1);
    }
  });

  it('creates independent input values from partial held controls', () => {
    expect(input()).toEqual(NO_INPUT);
    const down = input({ softDrop: true });
    expect(down).toEqual({ ...NO_INPUT, softDrop: true });
    down.right = true;
    expect(input()).toEqual(NO_INPUT);
  });
});

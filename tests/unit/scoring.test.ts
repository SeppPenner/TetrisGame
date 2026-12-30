import { describe, expect, it } from 'vitest';
import { TIMING } from '../../src/core/constants';
import { garbageForClear, gravityForLevel, isDifficultClear, scoreForClear, type ClearInfo } from '../../src/core/scoring';

function info(partial: Partial<ClearInfo> = {}): ClearInfo {
  return { lines: 0, spin: 'none', perfect: false, backToBack: false, combo: -1, ...partial };
}

describe('scoring', () => {
  it('scores singles to tetrises, scaled by the current level', () => {
    const totals = [0, 100, 300, 500, 800];
    expect(totals.map((_, lines) => scoreForClear(info({ lines }), 1))).toEqual(totals);
    expect(scoreForClear(info({ lines: 2 }), 5)).toBe(1500);
  });

  it('scores T-spins with or without lines and distinguishes minis', () => {
    expect([0, 1, 2, 3].map((lines) => scoreForClear(info({ spin: 'full', lines }), 1))).toEqual([400, 800, 1200, 1600]);
    expect([0, 1, 2].map((lines) => scoreForClear(info({ spin: 'mini', lines }), 1))).toEqual([100, 200, 400]);
    expect(isDifficultClear(0, 'full')).toBe(false);
    expect(isDifficultClear(1, 'mini')).toBe(true);
    expect(isDifficultClear(4, 'none')).toBe(true);
    expect(isDifficultClear(3, 'none')).toBe(false);
  });

  it('adds combo, back-to-back and the correct perfect clear bonus', () => {
    expect(scoreForClear(info({ lines: 1, combo: 1, perfect: true }), 2)).toBe(1900);
    expect(scoreForClear(info({ lines: 4, backToBack: true, combo: 2, perfect: true }), 1)).toBe(4500);
    expect(scoreForClear(info({ lines: 3, perfect: true }), 1)).toBe(2300);
  });
});

describe('battle garbage and gravity', () => {
  it('adds line, spin, combo and perfect clear attack bonuses', () => {
    expect([0, 1, 2, 3, 4].map((lines) => garbageForClear(info({ lines })))).toEqual([0, 0, 1, 2, 4]);
    expect(garbageForClear(info({ lines: 2, spin: 'full', backToBack: true, combo: 4 }))).toBe(7);
    expect(garbageForClear(info({ lines: 2, spin: 'mini' }))).toBe(1);
    expect(garbageForClear(info({ lines: 4, perfect: true, combo: 100 }))).toBe(19);
    expect(garbageForClear(info({ lines: 0, spin: 'full', combo: 10 }))).toBe(0);
  });

  it('accelerates with level and caps at 20 cells per fixed step', () => {
    expect(gravityForLevel(1)).toBe(1);
    expect(gravityForLevel(2)).toBeCloseTo(1 / 0.793);
    expect(gravityForLevel(10)).toBeGreaterThan(gravityForLevel(5));
    expect(gravityForLevel(30)).toBe(TIMING.maxGravity);
    expect(gravityForLevel(200)).toBe(TIMING.maxGravity);
  });
});

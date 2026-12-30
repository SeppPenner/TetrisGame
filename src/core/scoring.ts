import { GARBAGE, SCORE, TIMING } from './constants';

export type Spin = 'none' | 'mini' | 'full';

export interface ClearInfo {
  lines: number;
  spin: Spin;
  perfect: boolean;
  /** True when this clear earns the back-to-back bonus. */
  backToBack: boolean;
  /** Zero for the first clear in a combo, -1 when no lines were cleared. */
  combo: number;
}

export function isDifficultClear(lines: number, spin: Spin): boolean {
  return lines === 4 || (lines > 0 && spin !== 'none');
}

export function scoreForClear(info: ClearInfo, level: number): number {
  const { lines, spin, combo, backToBack, perfect } = info;
  const base = (spin === 'none' ? SCORE.normal : SCORE[spin])[lines] ?? 0;
  const perfectBonus = backToBack && lines === 4 ? SCORE.backToBackPerfectTetris : SCORE.perfect[lines] ?? 0;
  return (base * (backToBack ? SCORE.backToBack : 1) + Math.max(0, combo) * SCORE.combo + (perfect ? perfectBonus : 0)) * level;
}

export function garbageForClear(info: ClearInfo): number {
  const { lines, spin, combo, backToBack, perfect } = info;
  if (lines === 0) {
    return 0;
  }
  const base = (spin === 'none' ? GARBAGE.normal : GARBAGE[spin])[lines] ?? 0;
  const comboBonus = GARBAGE.combo[Math.min(combo, GARBAGE.combo.length - 1)] ?? 0;
  return base + comboBonus + (backToBack ? GARBAGE.backToBack : 0) + (perfect ? GARBAGE.perfect : 0);
}

/** Guideline gravity in cells per second, capped at 20G. */
export function gravityForLevel(level: number): number {
  const index = Math.max(0, level - 1);
  const base = TIMING.gravityBase - index * TIMING.gravityDecrement;
  return Math.min(TIMING.maxGravity, base > 0 ? base ** -index : TIMING.maxGravity);
}

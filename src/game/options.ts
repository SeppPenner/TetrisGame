import { DIFFICULTIES } from '../core/ai';
import { MAX_START_LEVEL } from '../core/constants';
import { MATCH_MODES } from '../core/modes';
import { WORLDS } from '../core/worldData';
import { isLanguage } from '../i18n/i18n';
import type { MatchSettings } from '../ui/screens';

export interface GameOptions {
  autostart?: boolean;
  autopilot?: boolean;
  timeScale?: number;
  seed?: number;
  settings?: Partial<MatchSettings>;
}

const MAX_TIME_SCALE = 20;

export function timeScale(value: number, fallback = 1): number {
  return Number.isFinite(value) && value >= 0 ? Math.min(value, MAX_TIME_SCALE) : fallback;
}

/** Visit-only options are applied before the game renders its first screen. */
export function readOptions(params: URLSearchParams): GameOptions {
  const settings: Partial<MatchSettings> = {};
  const world = WORLDS.find(({ id }) => id === params.get('world'));
  if (world) {
    settings.world = world.id;
  }
  const mode = MATCH_MODES.find((candidate) => candidate === params.get('mode'));
  if (mode) {
    settings.mode = mode;
  }
  const difficulty = DIFFICULTIES.find((candidate) => candidate === params.get('difficulty'));
  if (difficulty) {
    settings.difficulty = difficulty;
  }
  const level = Number(params.get('level'));
  if (Number.isInteger(level) && level >= 1 && level <= MAX_START_LEVEL) {
    settings.startLevel = level;
  }
  const quality = params.get('quality');
  if (quality === 'high' || quality === 'low') {
    settings.quality = quality;
  }
  const lang = params.get('lang');
  if (isLanguage(lang)) {
    settings.language = lang;
  }
  const speed = Number(params.get('speed'));
  const rawSeed = params.get('seed')?.trim();
  const seed = Number(rawSeed);
  return {
    autostart: params.get('autostart') === '1',
    autopilot: params.get('autopilot') === '1',
    timeScale: speed > 0 ? timeScale(speed) : 1,
    seed: rawSeed && Number.isSafeInteger(seed) ? seed : undefined,
    settings,
  };
}

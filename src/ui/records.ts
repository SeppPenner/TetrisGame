import type { Difficulty } from '../core/ai';
import type { Match } from '../core/match';
import type { MatchMode } from '../core/modes';
import { timeCentiseconds } from './format';

export interface MatchRecord {
  bestScore: number | null;
  bestLines: number | null;
  bestTime: number | null;
  wins: number;
}

export interface RecordResult {
  record: MatchRecord;
  newScore: boolean;
  newLines: boolean;
  newTime: boolean;
}

export interface RecordStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'tetrisgame.records';

export function recordKey(mode: MatchMode, difficulty: Difficulty, startLevel = 1): string {
  switch (mode) {
    case 'marathon': return `marathon:${startLevel}`;
    case 'sprint': return 'sprint';
    case 'battle': return `battle:${difficulty}`;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readAll(storage: RecordStorage | null): Record<string, unknown> {
  try {
    const data: unknown = JSON.parse(storage?.getItem(KEY) ?? '{}');
    return isObject(data) ? data : {};
  } catch {
    return {};
  }
}

function integer(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function time(value: unknown): number | null {
  return typeof value === 'number' && value > 0 && timeCentiseconds(value) !== null ? value : null;
}

function entry(value: unknown): MatchRecord {
  const data = isObject(value) ? value : {};
  return {
    bestScore: integer(data.bestScore),
    bestLines: integer(data.bestLines),
    bestTime: time(data.bestTime),
    wins: integer(data.wins) ?? 0,
  };
}

export function recordFor(key: string, storage: RecordStorage | null): MatchRecord {
  return entry(readAll(storage)[key]);
}

/** Updates only the record fields relevant to the finished match's mode. */
export function submitRecord(match: Match, playerId: number | null, storage: RecordStorage | null): RecordResult {
  const key = recordKey(match.mode, match.difficulty, match.startLevel);
  const all = readAll(storage);
  const record = entry(all[key]);
  const result: RecordResult = { record, newScore: false, newLines: false, newTime: false };
  const player = match.wells.find((well) => well.id === playerId);
  if (!player?.finished || player.autopilot || match.phase !== 'finished') {
    return result;
  }

  const battleWin = match.mode === 'battle' && match.winnerId === playerId;
  if (match.mode === 'marathon') {
    const score = integer(player.score);
    const lines = integer(player.lines);
    if (score !== null && (record.bestScore === null || score > record.bestScore)) {
      record.bestScore = score;
      result.newScore = true;
    }
    if (lines !== null && (record.bestLines === null || lines > record.bestLines)) {
      record.bestLines = lines;
      result.newLines = true;
    }
  } else if (match.winnerId === playerId) {
    const finish = time(player.finishTime);
    if (finish !== null && (record.bestTime === null || finish < record.bestTime)) {
      record.bestTime = finish;
      result.newTime = true;
    }
    if (battleWin) {
      record.wins = Math.min(record.wins + 1, Number.MAX_SAFE_INTEGER);
    }
  }

  if (storage && (result.newScore || result.newLines || result.newTime || battleWin)) {
    all[key] = record;
    try {
      storage.setItem(KEY, JSON.stringify(all));
    } catch {
      // Storage failure must not block the results screen.
    }
  }
  return result;
}

/** Keep changes for the current visit if persistent storage is blocked or full. */
export function withVisitFallback(open: () => RecordStorage): RecordStorage {
  const visit = new Map<string, string>();
  return {
    getItem: (key) => {
      const cached = visit.get(key);
      if (cached !== undefined) {
        return cached;
      }
      try {
        return open().getItem(key);
      } catch {
        return null;
      }
    },
    setItem: (key, value) => {
      try {
        open().setItem(key, value);
        visit.delete(key);
      } catch {
        visit.set(key, value);
      }
    },
  };
}

const storage = withVisitFallback(() => window.localStorage);

export function browserStorage(): RecordStorage {
  return storage;
}

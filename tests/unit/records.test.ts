import { describe, expect, it } from 'vitest';
import { SPRINT_LINES } from '../../src/core/constants';
import { NO_INPUT } from '../../src/core/input';
import { Match, type MatchOptions } from '../../src/core/match';
import { browserStorage, recordFor, recordKey, submitRecord, withVisitFallback, type RecordStorage } from '../../src/ui/records';

const KEY = 'tetrisgame.records';
const EMPTY = { bestScore: null, bestLines: null, bestTime: null, wins: 0 };

function memory(initial: Record<string, string> = {}): RecordStorage {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
  };
}

function match(options: Partial<MatchOptions> = {}): Match {
  return new Match({ mode: 'marathon', world: { id: 'sky-islands' }, seed: 7, difficulty: 'normal', countdown: 0, ...options });
}

function marathon(score: number, lines: number, startLevel = 1): Match {
  const game = match({ startLevel });
  Object.assign(game.player!, { score, lines, toppedOut: true });
  game.step(1 / 60, NO_INPUT);
  return game;
}

function sprint(seconds: number, won: boolean): Match {
  const game = match({ mode: 'sprint' });
  game.time = seconds - 1 / 60;
  Object.assign(game.player!, won ? { lines: SPRINT_LINES } : { toppedOut: true });
  game.step(1 / 60, NO_INPUT);
  return game;
}

function battle(seconds: number, outcome: 'win' | 'loss' | 'draw', difficulty: MatchOptions['difficulty'] = 'normal'): Match {
  const game = match({ mode: 'battle', difficulty });
  game.time = seconds - 1 / 60;
  game.wells[0]!.toppedOut = outcome !== 'win';
  game.wells[1]!.toppedOut = outcome !== 'loss';
  game.step(1 / 60, NO_INPUT);
  return game;
}

describe('records', () => {
  it('groups records by mode and the relevant setting', () => {
    expect(recordKey('marathon', 'hard')).toBe('marathon:1');
    expect(recordKey('marathon', 'easy', 10)).toBe('marathon:10');
    expect(recordKey('sprint', 'hard', 5)).toBe('sprint');
    expect(recordKey('battle', 'normal', 10)).toBe('battle:normal');
  });

  it('stores the best score and lines independently for each starting level', () => {
    const storage = memory();
    expect(submitRecord(marathon(600, 5), 0, storage)).toEqual({
      record: { ...EMPTY, bestScore: 600, bestLines: 5 }, newScore: true, newLines: true, newTime: false,
    });
    expect(submitRecord(marathon(800, 4), 0, storage)).toMatchObject({ newScore: true, newLines: false });
    expect(submitRecord(marathon(500, 7), 0, storage)).toMatchObject({ newScore: false, newLines: true });
    expect(submitRecord(marathon(800, 7), 0, storage)).toMatchObject({ newScore: false, newLines: false });
    submitRecord(marathon(120, 1, 5), 0, storage);
    expect(recordFor('marathon:1', storage)).toEqual({ ...EMPTY, bestScore: 800, bestLines: 7 });
    expect(recordFor('marathon:5', storage)).toEqual({ ...EMPTY, bestScore: 120, bestLines: 1 });
  });

  it('records only a completed sprint and only a faster time', () => {
    const storage = memory();
    expect(submitRecord(sprint(30, false), 0, storage).record).toEqual(EMPTY);
    expect(submitRecord(sprint(55, true), 0, storage).newTime).toBe(true);
    expect(submitRecord(sprint(57, true), 0, storage).newTime).toBe(false);
    expect(submitRecord(sprint(51, true), 0, storage).newTime).toBe(true);
    expect(recordFor('sprint', storage)).toEqual({ ...EMPTY, bestTime: 51 });
  });

  it('counts wins and keeps the fastest win for each battle difficulty', () => {
    const storage = memory();
    expect(submitRecord(battle(20, 'draw'), 0, storage).record).toEqual(EMPTY);
    expect(submitRecord(battle(30, 'loss'), 0, storage).record).toEqual(EMPTY);
    expect(submitRecord(battle(60, 'win'), 0, storage).newTime).toBe(true);
    expect(submitRecord(battle(70, 'win'), 0, storage).newTime).toBe(false);
    expect(submitRecord(battle(59, 'win'), 0, storage).newTime).toBe(true);
    expect(submitRecord(battle(25, 'win', 'easy'), 0, storage).record).toMatchObject({ bestTime: 25, wins: 1 });
    expect(recordFor('battle:normal', storage)).toEqual({ ...EMPTY, bestTime: 59, wins: 3 });
  });

  it('ignores ineligible players and unfinished matches', () => {
    const storage = memory();
    expect(submitRecord(match(), 0, storage).record).toEqual(EMPTY);
    const game = marathon(999, 40);
    expect(submitRecord(game, null, storage).record).toEqual(EMPTY);
    game.player!.autopilot = true;
    expect(submitRecord(game, 0, storage).record).toEqual(EMPTY);
  });

  it('ignores malformed JSON and invalid fields', () => {
    expect(recordFor('sprint', null)).toEqual(EMPTY);
    for (const value of ['not json', 'null', '[]', '{"sprint":null}', '{"sprint":10}']) {
      expect(recordFor('sprint', memory({ [KEY]: value }))).toEqual(EMPTY);
    }
    const invalid = '{"sprint":{"bestScore":-1,"bestLines":1.2,"bestTime":"1","wins":-1}}';
    expect(recordFor('sprint', memory({ [KEY]: invalid }))).toEqual(EMPTY);
    const game = sprint(62, true);
    game.player!.finishTime = 0;
    expect(submitRecord(game, 0, null).record).toEqual(EMPTY);
  });

  it('rejects stored and submitted times that cannot be displayed in safe centiseconds', () => {
    for (const bestTime of [1e14, 1e308]) {
      const storage = memory({ [KEY]: JSON.stringify({ sprint: { bestTime } }) });
      expect(recordFor('sprint', storage)).toEqual(EMPTY);
      expect(submitRecord(sprint(bestTime, true), 0, storage)).toMatchObject({ record: EMPTY, newTime: false });
      expect(submitRecord(sprint(55, true), 0, storage).newTime).toBe(true);
    }
  });

  it('keeps the win count representable when the stored count is at its maximum', () => {
    const wins = Number.MAX_SAFE_INTEGER;
    const key = 'battle:normal';
    const storage = memory({ [KEY]: JSON.stringify({ [key]: { wins } }) });
    expect(submitRecord(battle(20, 'win'), 0, storage).record.wins).toBe(wins);
    expect(recordFor(key, storage).wins).toBe(wins);
  });

  it('keeps changes for the visit when storage is blocked or full', () => {
    const blocked = withVisitFallback(() => { throw new Error('blocked'); });
    const full = withVisitFallback(() => ({
      getItem: () => null,
      setItem: () => { throw new Error('full'); },
    }));
    for (const storage of [blocked, full]) {
      expect(submitRecord(sprint(59, true), 0, storage).newTime).toBe(true);
      expect(submitRecord(sprint(60, true), 0, storage).newTime).toBe(false);
      expect(recordFor('sprint', storage).bestTime).toBe(59);
    }
  });

  it('uses persistent storage when it is available and tolerates write errors', () => {
    const disk = memory();
    submitRecord(sprint(62, true), 0, withVisitFallback(() => disk));
    expect(recordFor('sprint', disk).bestTime).toBe(62);
    expect(browserStorage()).toBe(browserStorage());
    const readOnly = { getItem: () => null, setItem: () => { throw new Error('read only'); } };
    expect(submitRecord(sprint(60, true), 0, readOnly).newTime).toBe(true);
  });
});

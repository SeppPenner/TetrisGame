import { AiPlayer, type Difficulty } from './ai';
import { BATTLE, COUNTDOWN_SECONDS, MAX_START_LEVEL, SPRINT_LINES, TIME_EPSILON } from './constants';
import type { EmitEvent, MatchEvent } from './events';
import { NO_INPUT, type PlayerInput } from './input';
import { clamp } from './math';
import type { MatchMode } from './modes';
import { Rng } from './rng';
import { Well } from './well';
import type { WorldDefinition } from './worldData';

export type MatchPhase = 'countdown' | 'playing' | 'finished';

export interface MatchOptions {
  mode: MatchMode;
  world: WorldDefinition;
  seed: number;
  difficulty: Difficulty;
  startLevel?: number;
  countdown?: number;
  /** AI controls every well, with no designated human player. */
  demo?: boolean;
}

/** Headless match simulation, deterministic for a seed and an input sequence. */
export class Match {
  readonly mode: MatchMode;
  readonly world: WorldDefinition;
  readonly difficulty: Difficulty;
  readonly startLevel: number;
  phase: MatchPhase = 'countdown';
  time = 0;
  countdown: number;
  readonly wells: readonly Well[];
  readonly player: Well | undefined;

  private readonly drivers: readonly AiPlayer[];
  private countdownValue: number;
  private winner: number | null = null;
  private sprintGoalTime: number | null = null;
  private nextSuddenDeathWave: number = BATTLE.suddenDeathAfter;
  private suddenDeathInterval: number = BATTLE.suddenDeathInterval;
  private events: MatchEvent[] = [];
  private readonly emit: EmitEvent = (event) => {
    this.events.push(event);
  };

  constructor(options: MatchOptions) {
    this.mode = options.mode;
    this.world = options.world;
    this.difficulty = options.difficulty;
    const level = Math.trunc(options.startLevel ?? 1);
    const countdown = options.countdown ?? COUNTDOWN_SECONDS;
    this.startLevel = this.mode === 'marathon' && Number.isFinite(level) ? clamp(level, 1, MAX_START_LEVEL) : 1;
    this.countdown = Number.isFinite(countdown) ? Math.max(0, countdown) : COUNTDOWN_SECONDS;
    this.countdownValue = Math.ceil(this.countdown);
    const seedSource = new Rng(options.seed);
    const nextSeed = (): number => seedSource.int(0, 0xffffffff);
    const bagSeed = nextSeed();
    const count = this.mode === 'battle' ? 2 : 1;
    // Both sides get the same piece sequence and independent garbage and AI streams.
    this.wells = Array.from({ length: count }, (_, id) => new Well(
      id, id === 0 && !options.demo, this.mode, this.startLevel, new Rng(bagSeed), new Rng(nextSeed()), this.emit,
    ));
    this.player = this.wells.find((well) => well.isPlayer);
    this.drivers = this.wells.map((well) => new AiPlayer(new Rng(nextSeed()), well.isPlayer ? 'hard' : this.difficulty));
    if (this.countdown === 0) {
      this.begin();
    } else {
      this.emit({ type: 'countdown', value: this.countdownValue });
    }
  }

  get playing(): boolean {
    return this.phase === 'playing';
  }

  get winnerId(): number | null {
    return this.winner;
  }

  step(dt: number, playerInput: PlayerInput = NO_INPUT): void {
    if (this.phase === 'finished' || !Number.isFinite(dt) || dt <= 0) {
      return;
    }
    if (this.phase === 'countdown') {
      this.advanceCountdown(dt, playerInput);
      return;
    }
    if (this.sprintGoalTime === null) {
      this.time += dt;
    }
    if (this.mode === 'battle') {
      if (this.time + TIME_EPSILON >= BATTLE.speedUpAfter) {
        this.updateBattleLevel();
      }
      this.queueSuddenDeathGarbage();
    }
    const attacks = this.wells.map((well, id) => {
      const controls = well.isPlayer && !well.autopilot ? playerInput : this.drivers[id]!.decide(well, dt);
      return well.step(dt, controls);
    });
    if (this.mode === 'battle') {
      this.exchangeAttacks(attacks[0]!, attacks[1]!);
    }
    for (const well of this.wells) {
      well.resolveEntry();
    }
    this.checkFinish();
  }

  drainEvents(): MatchEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  setAutopilot(wellId: number, enabled: boolean): void {
    const well = this.wells[wellId];
    if (this.phase !== 'finished' && well && well.autopilot !== enabled) {
      well.autopilot = enabled;
      this.drivers[wellId]!.reset();
    }
  }

  private advanceCountdown(dt: number, playerInput: PlayerInput): void {
    this.player?.rememberInput(playerInput);
    this.countdown = Math.max(0, this.countdown - dt);
    const value = Math.max(0, Math.ceil(this.countdown - TIME_EPSILON));
    while (this.countdownValue - 1 > value) {
      this.emit({ type: 'countdown', value: --this.countdownValue });
    }
    if (value === 0) {
      this.begin();
    } else if (value < this.countdownValue) {
      this.countdownValue = value;
      this.emit({ type: 'countdown', value });
    }
  }

  private begin(): void {
    this.phase = 'playing';
    this.countdown = 0;
    this.emit({ type: 'countdown', value: 0 });
    for (const well of this.wells) {
      well.resolveEntry();
    }
    this.checkFinish();
  }

  /** Applies the same rising gravity to both sides of a long battle. */
  private updateBattleLevel(): void {
    const boosts = Math.floor((this.time + TIME_EPSILON - BATTLE.speedUpAfter) / BATTLE.secondsPerLevel);
    const level = Math.min(BATTLE.maxLevel, BATTLE.firstBoostedLevel + boosts);
    for (const well of this.wells) {
      if (well.level !== level) {
        well.level = level;
        this.emit({ type: 'levelUp', wellId: well.id, level });
      }
    }
  }

  private queueSuddenDeathGarbage(): void {
    const time = Math.min(this.time + TIME_EPSILON, BATTLE.timeLimit);
    while (this.nextSuddenDeathWave <= time) {
      for (const well of this.wells) {
        well.pendingGarbage += BATTLE.suddenDeathLines;
      }
      this.nextSuddenDeathWave += this.suddenDeathInterval;
      this.suddenDeathInterval = Math.max(BATTLE.suddenDeathMinInterval, this.suddenDeathInterval - BATTLE.suddenDeathIntervalDecrease);
    }
  }

  private exchangeAttacks(first: number, second: number): void {
    const a = this.wells[0]!;
    const b = this.wells[1]!;
    const cancelA = Math.min(first, a.pendingGarbage);
    const cancelB = Math.min(second, b.pendingGarbage);
    a.pendingGarbage -= cancelA;
    b.pendingGarbage -= cancelB;
    const difference = (first - cancelA) - (second - cancelB);
    if (difference > 0) {
      this.sendAttack(a, b, difference);
    } else if (difference < 0) {
      this.sendAttack(b, a, -difference);
    }
  }

  private sendAttack(source: Well, target: Well, lines: number): void {
    source.attackSent += lines;
    target.pendingGarbage += lines;
    this.emit({ type: 'attack', fromId: source.id, toId: target.id, lines });
  }

  private checkFinish(): void {
    const first = this.wells[0]!;
    if (this.mode === 'battle') {
      const second = this.wells[1]!;
      if (first.toppedOut || second.toppedOut) {
        this.finish(first.toppedOut === second.toppedOut ? null : first.toppedOut ? second.id : first.id);
      } else if (this.time + TIME_EPSILON >= BATTLE.timeLimit) {
        this.finish(null);
      }
      return;
    }
    if (this.mode === 'sprint' && first.lines >= SPRINT_LINES) {
      this.sprintGoalTime ??= this.time;
    }
    if (first.reachedSprintGoal) {
      this.finish(first.id);
    } else if (first.toppedOut) {
      this.finish(null);
    }
  }

  private finish(winnerId: number | null): void {
    this.winner = winnerId;
    for (const well of this.wells) {
      well.commitClear();
      well.finished = true;
      well.finishTime = this.time;
      this.emit({ type: 'finish', wellId: well.id, won: well.id === winnerId, time: this.time });
    }
    this.phase = 'finished';
    this.emit({ type: 'matchOver' });
  }
}

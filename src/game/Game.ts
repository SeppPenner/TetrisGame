import { Sound } from '../audio/audio';
import { musicTempo } from '../audio/music';
import { PHYSICS_DT } from '../core/constants';
import type { MatchEvent } from '../core/events';
import { NO_INPUT } from '../core/input';
import { Match } from '../core/match';
import { WORLDS } from '../core/worldData';
import { language, t } from '../i18n/i18n';
import { GameRenderer } from '../render/GameRenderer';
import { Hud } from '../ui/hud';
import { browserStorage, submitRecord, type RecordResult } from '../ui/records';
import { Screens, type MatchSettings } from '../ui/screens';
import { Controls, type Shortcut } from './controls';
import { fillRows, giveGarbage, snapshotWell, stackHeight, topOut } from './debug';
import { type GameOptions, timeScale } from './options';

type GameMode = 'menu' | 'match' | 'paused' | 'results';

const MAX_FRAME_SECONDS = 0.1;
const MAX_STEPS_PER_FRAME = 120;
const RESULTS_DELAY = 1.25;

/** Coordinates the fixed-step simulation, presentation and browser lifecycle. */
export class Game {
  private readonly renderer: GameRenderer;
  private readonly hud: Hud;
  private readonly screens: Screens;
  private readonly controls: Controls;
  private readonly sound = new Sound();
  private match: Match;
  private mode: GameMode = 'menu';
  private lastSettings: MatchSettings;
  private scale: number;
  private seed: number;
  private autopilot: boolean;
  private usedAutopilot = false;
  private demoSeed = 1;
  private accumulator = 0;
  private last = 0;
  private alpha = 1;
  private fps = 60;
  private resultsTimer: number | null = null;
  private record: RecordResult | null = null;
  private ready = false;
  private contextLost = false;

  constructor(root: HTMLElement, options: GameOptions = {}) {
    this.scale = timeScale(options.timeScale ?? 1);
    this.seed = (options.seed ?? Math.random() * 0x100000000) >>> 0;
    this.autopilot = options.autopilot ?? false;

    const stage = document.createElement('div');
    stage.className = 'stage';
    root.appendChild(stage);
    this.renderer = new GameRenderer(stage);
    this.hud = new Hud(root);
    this.screens = new Screens(root, {
      onStart: (settings) => this.startMatch(settings),
      onResume: () => this.setPaused(false),
      onRestart: () => this.startMatch(this.lastSettings),
      onMenu: () => this.toMenu(),
      onToggleMute: () => this.sound.toggleMute(),
      onQuality: (quality) => this.renderer.setQuality(quality),
      onWorld: () => this.refreshDemo(),
      onMode: () => this.refreshDemo(),
      onLanguage: () => {
        if (this.ready) {
          this.localize();
        }
      },
      onInteract: () => {
        this.sound.unlock();
        this.sound.click();
      },
    });
    this.screens.applySettings(options.settings ?? {});
    this.lastSettings = { ...this.screens.settings };
    this.screens.setMuted(this.sound.isMuted);
    this.renderer.setQuality(this.lastSettings.quality);
    this.controls = new Controls(root, {
      acceptsInput: () => this.mode === 'match' && this.match.phase === 'playing',
      shortcut: (action) => this.shortcut(action),
      onGesture: () => this.sound.unlock(),
      onLeave: () => {
        this.setPaused(true);
        this.sound.sleep();
      },
      onReturn: () => {
        if (!document.hidden) {
          this.sound.wake();
        }
      },
    });

    this.match = this.createDemo();
    this.ready = true;
    if (options.autostart) {
      this.startMatch(this.lastSettings);
    } else {
      this.renderer.attach(this.match, null, 'menu');
      this.screens.showMenu();
    }
    this.localize();
    const canvas = this.renderer.renderer.domElement;
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.contextLost = true;
      this.setPaused(true);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
    });
    window.__tetris = this.debugHook();
  }

  start(): void {
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  private localize(): void {
    document.documentElement.lang = language();
    document.title = t('app.title');
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('app.description'));
    this.hud.localize();
    this.controls.localize();
    this.renderer.relabel();
  }

  private worldFor(id: MatchSettings['world']): Match['world'] {
    return WORLDS.find((world) => world.id === id) ?? WORLDS[0]!;
  }

  private createDemo(): Match {
    const { world, mode } = this.screens.settings;
    return new Match({ mode, world: this.worldFor(world), seed: this.demoSeed++, difficulty: 'hard', countdown: 0, demo: true });
  }

  private refreshDemo(): void {
    if (!this.ready || this.mode !== 'menu') {
      return;
    }
    this.match = this.createDemo();
    this.resetClock();
    this.renderer.attach(this.match, null, 'menu');
  }

  private startMatch(settings: MatchSettings): void {
    this.sound.unlock();
    this.sound.stopMusic();
    this.lastSettings = { ...settings };
    this.match = new Match({
      mode: settings.mode,
      world: this.worldFor(settings.world),
      seed: this.seed,
      difficulty: settings.difficulty,
      startLevel: settings.startLevel,
    });
    this.seed = (this.seed + 1) >>> 0;
    const playerId = this.match.player!.id;
    this.match.setAutopilot(playerId, this.autopilot);
    this.usedAutopilot = this.autopilot;
    this.mode = 'match';
    this.record = null;
    this.resultsTimer = null;
    this.resetClock();
    this.controls.reset();
    this.renderer.setQuality(settings.quality);
    this.renderer.attach(this.match, playerId, 'match');
    this.screens.hideAll();
    this.hud.show(this.match);
    this.controls.setTouchVisible(true);
    if (this.contextLost) {
      this.setPaused(true);
    } else {
      this.sound.startMusic(this.currentTempo());
    }
  }

  private toMenu(): void {
    this.mode = 'menu';
    this.resultsTimer = null;
    this.sound.stopMusic();
    this.controls.reset();
    this.controls.setTouchVisible(false);
    this.hud.hide();
    this.refreshDemo();
    this.screens.showMenu();
  }

  private resetClock(): void {
    this.accumulator = 0;
    this.alpha = 1;
    this.last = performance.now();
  }

  private setPaused(paused: boolean): boolean {
    if (paused && this.mode === 'match' && this.match.phase !== 'finished') {
      this.mode = 'paused';
      this.controls.reset();
      this.controls.setTouchVisible(false);
      this.screens.showPause(true);
      this.sound.stopMusic();
      return true;
    }
    if (!paused && this.mode === 'paused' && !this.contextLost) {
      this.mode = 'match';
      this.controls.reset();
      this.controls.setTouchVisible(this.match.phase !== 'finished');
      this.screens.showPause(false);
      if (this.match.phase !== 'finished') {
        this.sound.startMusic(this.currentTempo());
      }
      this.last = performance.now();
      return true;
    }
    return false;
  }

  private shortcut(action: Shortcut): boolean {
    switch (action) {
      case 'pause':
        if (this.screens.helpOpen) {
          this.screens.closeHelp();
          return true;
        }
        return this.setPaused(this.mode !== 'paused');
      case 'mute':
        this.screens.setMuted(this.sound.toggleMute());
        return true;
      case 'restart':
        if (this.mode !== 'menu') {
          this.startMatch(this.lastSettings);
          return true;
        }
        return false;
      case 'enter':
        if (this.mode === 'menu' && !this.screens.helpOpen) {
          this.startMatch(this.screens.settings);
          return true;
        }
        if (this.mode === 'results') {
          this.startMatch(this.lastSettings);
          return true;
        }
        return false;
    }
  }

  private currentTempo(): number {
    return musicTempo(this.match.player?.level ?? 1, stackHeight(this.match.player));
  }

  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const elapsed = Math.max(0, (now - this.last) / 1000);
    const real = Math.min(MAX_FRAME_SECONDS, elapsed);
    this.last = now;
    if (elapsed > 0) {
      this.fps += (1 / elapsed - this.fps) * 0.05;
    }
    this.controls.poll();
    const paused = this.mode === 'paused';
    if (!paused && this.mode !== 'results') {
      this.advance(real * this.scale);
    }
    if (this.mode === 'menu' && this.match.phase === 'finished') {
      this.refreshDemo();
    }
    if (this.mode === 'match') {
      if (this.match.phase === 'finished') {
        this.updateResults(elapsed);
      } else {
        this.sound.setMusicTempo(this.currentTempo());
      }
    }

    this.renderer.render(paused ? 0 : real * this.scale, this.alpha);
    if (this.mode !== 'menu') {
      this.hud.update(this.match, this.match.player?.id ?? null, paused ? 0 : real);
    }
  };

  private advance(dt: number): void {
    this.accumulator = Math.min(this.accumulator + dt, PHYSICS_DT * MAX_STEPS_PER_FRAME);
    while (this.accumulator >= PHYSICS_DT && this.match.phase !== 'finished') {
      const playing = this.match.phase === 'playing';
      this.match.step(PHYSICS_DT, this.mode === 'match' && playing ? this.controls.read() : NO_INPUT);
      this.renderer.captureStep();
      this.accumulator -= PHYSICS_DT;
      if (!playing && this.match.playing && this.mode === 'match') {
        this.controls.reset();
      }
      this.handleEvents(this.match.drainEvents());
    }
    this.alpha = this.match.phase === 'finished' ? 1 : this.accumulator / PHYSICS_DT;
  }

  private handleEvents(events: MatchEvent[]): void {
    if (events.length === 0) {
      return;
    }
    this.renderer.handleEvents(events);
    if (this.mode === 'menu') {
      return;
    }
    const playerId = this.match.player?.id ?? null;
    for (const event of events) {
      this.hud.onEvent(event, this.match, playerId);
      this.sound.play(event, playerId);
    }
  }

  private updateResults(elapsed: number): void {
    const playerId = this.match.player?.id ?? null;
    if (this.resultsTimer === null) {
      this.sound.stopMusic();
      this.controls.setTouchVisible(false);
      this.resultsTimer = RESULTS_DELAY;
      if (playerId !== null && !this.usedAutopilot) {
        this.record = submitRecord(this.match, playerId, browserStorage());
      }
      return;
    }
    this.resultsTimer -= elapsed;
    if (this.resultsTimer <= 0) {
      this.mode = 'results';
      this.screens.showResults(this.match, playerId, this.record);
    }
  }

  private debugHook() {
    return {
      state: () => ({
        mode: this.mode,
        phase: this.match.phase,
        world: this.match.world.id,
        matchMode: this.match.mode,
        language: language(),
        time: this.match.time,
        difficulty: this.match.difficulty,
        fps: Math.round(this.fps),
        audio: this.sound.status(),
        render: this.renderer.stats(),
        wells: this.match.wells.length,
        winnerId: this.match.winnerId,
        player: snapshotWell(this.match.player),
        opponent: snapshotWell(this.match.wells.find((well) => !well.isPlayer && this.match.player !== undefined)),
      }),
      setTimeScale: (value: number) => {
        this.scale = timeScale(value, this.scale);
      },
      setAutopilot: (enabled: boolean) => {
        this.autopilot = enabled;
        if (this.mode === 'match' || this.mode === 'paused') {
          const player = this.match.player;
          if (player && this.match.phase !== 'finished') {
            this.match.setAutopilot(player.id, enabled);
            this.usedAutopilot ||= enabled;
          }
        }
      },
      fillRows: (count: number, hole: number) => this.handleEvents(fillRows(this.match, count, hole)),
      giveGarbage: (lines: number) => giveGarbage(this.match, lines),
      topOut: () => this.handleEvents(topOut(this.match)),
    };
  }
}

declare global {
  interface Window {
    __tetris?: ReturnType<Game['debugHook']>;
  }
}

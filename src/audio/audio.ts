import type { MatchEvent } from '../core/events';
import { MUSIC_BPM, Music } from './music';
import { Synth } from './synth';

const MUTE_KEY = 'tetrisgame.muted';
const MASTER_VOLUME = 0.62;
const MIN_EFFECT_INTERVAL = 0.045;

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private synth: Synth | null = null;
  private music: Music | null = null;
  private musicWanted = false;
  private bpm = MUSIC_BPM;
  private asleep = false;
  private muted = false;
  private readonly lastEffect = new Map<MatchEvent['type'], number>();

  constructor() {
    try {
      this.muted = window.localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      // Storage can be blocked, audio still works for the session.
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  status(): { context: AudioContextState | 'none'; music: boolean } {
    return { context: this.ctx?.state ?? 'none', music: this.music?.playing ?? false };
  }

  /** Browser audio starts with user activation, including after a URL autostart. */
  unlock(): void {
    if (this.asleep || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) {
      return;
    }
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        return;
      }
      let ctx: AudioContext;
      try {
        ctx = new Ctor();
      } catch {
        return;
      }
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : MASTER_VOLUME;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -13;
      compressor.ratio.value = 4;
      master.connect(compressor).connect(ctx.destination);
      const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        samples[i] = Math.random() * 2 - 1;
      }
      this.ctx = ctx;
      this.master = master;
      this.synth = new Synth(ctx, master, noise);
      this.music = new Music(ctx, master, noise);
      ctx.addEventListener('statechange', () => this.syncMusic());
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    this.syncMusic();
  }

  sleep(): void {
    this.asleep = true;
    this.syncMusic();
    this.synth?.stop();
    this.lastEffect.clear();
    void this.ctx?.suspend().catch(() => undefined);
  }

  wake(): void {
    this.asleep = false;
    if (this.ctx && this.ctx.state !== 'closed') {
      // Queue after any in-flight suspend from a quick blur followed by focus.
      void this.ctx.resume().catch(() => undefined);
    }
  }

  startMusic(bpm = MUSIC_BPM): void {
    this.musicWanted = true;
    this.setMusicTempo(bpm);
    this.syncMusic();
  }

  stopMusic(): void {
    this.musicWanted = false;
    this.syncMusic();
  }

  setMusicTempo(bpm: number): void {
    this.bpm = bpm;
    this.music?.setTempo(bpm);
  }

  private syncMusic(): void {
    if (this.musicWanted && !this.asleep && this.ctx?.state === 'running') {
      this.music?.setTempo(this.bpm);
      this.music?.start();
    } else {
      this.music?.stop();
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // The control remains available without storage.
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER_VOLUME, this.ctx.currentTime, 0.025);
    }
    return this.muted;
  }

  click(): void {
    if (this.ctx?.state === 'running' && !this.asleep) {
      this.synth?.tone('triangle', 820, 630, { time: this.ctx.currentTime, duration: 0.07, volume: 0.17 });
    }
  }

  play(event: MatchEvent, playerId: number | null): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.asleep || this.muted || !this.synth) {
      return;
    }
    if (('wellId' in event && event.wellId !== playerId) ||
        (event.type === 'attack' && event.fromId !== playerId && event.toId !== playerId)) {
      return;
    }
    const time = this.ctx.currentTime;
    if (time - (this.lastEffect.get(event.type) ?? -Infinity) < MIN_EFFECT_INTERVAL) {
      return;
    }
    this.lastEffect.set(event.type, time);
    const synth = this.synth;
    const tone = (type: OscillatorType, from: number, to: number, duration: number, volume: number, delay = 0): void => {
      synth.tone(type, from, to, { time: time + delay, duration, volume });
    };
    const chime = (pitches: readonly number[], spacing: number, volume: number): void => {
      pitches.forEach((pitch, i) => tone('triangle', pitch, pitch, 0.23, volume, i * spacing));
    };
    switch (event.type) {
      case 'countdown':
        if (event.value > 0) {
          tone('triangle', 480, 480, 0.16, 0.24);
        } else {
          chime([620, 930, 1240], 0.045, 0.25);
        }
        break;
      case 'move':
        tone('sine', 175, 125, 0.036, 0.11);
        break;
      case 'softDrop':
        tone('sine', 236, 148, 0.04, 0.07);
        break;
      case 'rotate':
        tone('triangle', 365, 625, 0.078, 0.14);
        break;
      case 'hold':
        tone('triangle', 540, 255, 0.126, 0.15);
        tone('sine', 385, 550, 0.115, 0.12, 0.052);
        break;
      case 'hardDrop':
        synth.hiss('bandpass', 3100, 360, { time, duration: 0.14, volume: 0.25 });
        tone('sine', 145, 52, 0.17, 0.3);
        break;
      case 'lock':
        tone('triangle', 104, 63, 0.095, 0.17);
        break;
      case 'clear': {
        const { lines, spin, perfect, combo } = event.info;
        if (perfect || lines === 4) {
          chime([392, 523, 659, 784, 1047], 0.055, 0.28);
        } else if (spin !== 'none') {
          chime(lines > 0 ? [440, 554, 740, 880] : [440, 554], 0.066, 0.2);
        } else if (lines > 0) {
          const pitch = 450 + 30 * Math.min(7, combo);
          chime([pitch, pitch * 1.5, ...(lines > 1 ? [pitch * 2] : [])], 0.052, 0.23);
        }
        break;
      }
      case 'levelUp':
        chime([587, 880, 1175], 0.105, 0.22);
        break;
      case 'attack':
        tone('triangle', 180, 90, 0.24, 0.19);
        break;
      case 'garbage':
        synth.hiss('lowpass', 850, 200, { time, duration: 0.25, volume: 0.25 });
        break;
      case 'topOut':
        tone('triangle', 154, 48, 0.32, 0.26);
        break;
      case 'finish':
        chime(event.won ? [494, 622, 740, 988, 1245] : [466, 370, 277], 0.11, 0.24);
        break;
      default:
        break;
    }
  }
}

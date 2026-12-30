import { Synth } from './synth';

export const MUSIC_BPM = 108;
export const MAX_MUSIC_BPM = 158;
export const STEPS_PER_BAR = 16;

type StepNote = readonly [step: number, midi: number, lengthInSteps: number];

interface Bar {
  bass: number;
  chord: readonly number[];
  lead: readonly StepNote[];
}

/** Eight bars of original synth music. Positions and lengths are in sixteenths. */
export const SCORE: readonly Bar[] = [
  { bass: 42, chord: [57, 61, 64, 68], lead: [[1, 73, 2], [4, 76, 2], [7, 68, 3], [12, 69, 2]] },
  { bass: 38, chord: [57, 61, 64, 66], lead: [[0, 66, 3], [6, 73, 2], [10, 76, 2], [13, 73, 2]] },
  { bass: 45, chord: [56, 59, 61, 64], lead: [[2, 71, 3], [7, 76, 2], [10, 80, 2], [14, 78, 2]] },
  { bass: 40, chord: [54, 59, 63, 66], lead: [[0, 75, 4], [6, 71, 2], [11, 66, 2]] },
  { bass: 42, chord: [57, 61, 64, 68], lead: [[1, 73, 2], [4, 76, 2], [7, 80, 3], [12, 81, 2]] },
  { bass: 47, chord: [57, 61, 62, 66], lead: [[0, 78, 3], [6, 73, 2], [9, 74, 2], [13, 69, 2]] },
  { bass: 38, chord: [54, 57, 61, 64], lead: [[2, 66, 3], [7, 69, 2], [10, 76, 3], [14, 73, 2]] },
  { bass: 40, chord: [56, 59, 61, 66], lead: [[0, 71, 3], [5, 68, 2], [9, 66, 4], [15, 68, 1]] },
];

const BASS_STEPS: readonly StepNote[] = [[0, 0, 3], [3, 12, 1], [6, 7, 2], [8, 0, 3], [12, 12, 2], [15, 7, 1]];
const LOOP_STEPS = SCORE.length * STEPS_PER_BAR;
const LOOKAHEAD = 0.12;
const INTERVAL_MS = 25;

export function midiToFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

export function musicTempo(level: number, stackHeight: number): number {
  const levelBoost = Math.max(0, level - 1) * 2.5;
  const stackBoost = Math.max(0, stackHeight - 10) * 2.4;
  return Math.min(MAX_MUSIC_BPM, Math.round(MUSIC_BPM + levelBoost + stackBoost));
}

/** Schedules against the audio clock so rendering and simulation speed cannot change the beat. */
export class Music {
  private timer: number | null = null;
  private step = 0;
  private nextTime = 0;
  private bpm = MUSIC_BPM;
  private bus: GainNode | null = null;

  constructor(
    private readonly ctx: AudioContext,
    private readonly destination: AudioNode,
    private readonly noise: AudioBuffer,
  ) {}

  get playing(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.playing) {
      return;
    }
    const bus = this.ctx.createGain();
    bus.gain.value = 0.46;
    bus.connect(this.destination);
    this.bus = bus;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.045;
    const synth = new Synth(this.ctx, bus, this.noise);
    this.schedule(synth);
    this.timer = window.setInterval(() => this.schedule(synth), INTERVAL_MS);
  }

  stop(): void {
    if (this.timer === null || !this.bus) {
      return;
    }
    window.clearInterval(this.timer);
    this.timer = null;
    const bus = this.bus;
    this.bus = null;
    bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.018);
    window.setTimeout(() => bus.disconnect(), 140);
  }

  setTempo(bpm: number): void {
    this.bpm = Number.isFinite(bpm) ? Math.min(MAX_MUSIC_BPM, Math.max(MUSIC_BPM, bpm)) : MUSIC_BPM;
  }

  private schedule(synth: Synth): void {
    if (this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const stepDuration = 60 / this.bpm / 4;
    const skipped = Math.max(0, Math.ceil((now - this.nextTime) / stepDuration));
    this.step = (this.step + skipped) % LOOP_STEPS;
    this.nextTime += skipped * stepDuration;
    while (this.nextTime < now + LOOKAHEAD) {
      this.playStep(synth, this.step, this.nextTime, stepDuration);
      this.nextTime += stepDuration;
      this.step = (this.step + 1) % LOOP_STEPS;
    }
  }

  private playStep(synth: Synth, step: number, time: number, unit: number): void {
    const bar = SCORE[Math.floor(step / STEPS_PER_BAR)]!;
    const beat = step % STEPS_PER_BAR;
    const play = (midi: number, type: OscillatorType, duration: number, volume: number, cutoff?: number): void => {
      const pitch = midiToFrequency(midi);
      synth.tone(type, pitch, pitch, { time, duration, volume }, cutoff);
    };
    const bass = BASS_STEPS.find(([position]) => position === beat);
    if (bass) {
      play(bar.bass + bass[1], 'triangle', bass[2] * unit * 0.92, beat === 0 || beat === 8 ? 0.37 : 0.23);
    }
    const lead = bar.lead.find(([position]) => position === beat);
    if (lead) {
      play(lead[1], 'triangle', lead[2] * unit, 0.23);
      play(lead[1] + 12, 'sine', lead[2] * unit * 0.72, 0.045);
    }
    if (beat === 2 || beat === 10) {
      for (const note of bar.chord) {
        play(note, 'sawtooth', 3.2 * unit, 0.075, 1150);
      }
    }
    if (beat === 0 || beat === 8 || beat === 11) {
      synth.tone('sine', 126, 46, { time, duration: 0.14, volume: 0.45, attack: 0.002 });
    }
    if (beat === 4 || beat === 12) {
      synth.hiss('bandpass', 2050, 1250, { time, duration: 0.11, volume: 0.22, attack: 0.003 });
    }
    if (beat % 2 === 0 || beat === 15) {
      const accent = beat % 4 === 2;
      synth.hiss('highpass', 6300, 7100, { time, duration: accent ? 0.06 : 0.032, volume: accent ? 0.075 : 0.04, attack: 0.002 });
    }
  }
}

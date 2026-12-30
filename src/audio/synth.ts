const SILENCE = 0.0001;

interface Envelope {
  time: number;
  duration: number;
  volume: number;
  attack?: number;
}

export class Synth {
  private readonly sources = new Set<AudioScheduledSourceNode>();

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    private readonly noise: AudioBuffer,
  ) {}

  tone(type: OscillatorType, from: number, to: number, envelope: Envelope, cutoff?: number): void {
    const oscillator = this.ctx.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, envelope.time);
    if (from !== to) {
      oscillator.frequency.exponentialRampToValueAtTime(to, envelope.time + envelope.duration);
    }
    const filter = cutoff === undefined ? undefined : this.filter('lowpass', cutoff);
    this.play(oscillator, envelope, filter);
  }

  hiss(type: BiquadFilterType, from: number, to: number, envelope: Envelope): void {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = this.filter(type, from);
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(from, envelope.time);
    filter.frequency.exponentialRampToValueAtTime(to, envelope.time + envelope.duration);
    this.play(source, envelope, filter, (envelope.time * 0.37) % 0.5);
  }

  stop(): void {
    for (const source of this.sources) {
      source.stop();
    }
    this.sources.clear();
  }

  private filter(type: BiquadFilterType, frequency: number): BiquadFilterNode {
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    return filter;
  }

  private play(
    source: OscillatorNode | AudioBufferSourceNode,
    { time, duration, volume, attack = 0.008 }: Envelope,
    filter?: BiquadFilterNode,
    offset?: number,
  ): void {
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(SILENCE, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + attack);
    gain.gain.exponentialRampToValueAtTime(SILENCE, time + duration);
    if (filter) {
      source.connect(filter);
      filter.connect(gain);
    } else {
      source.connect(gain);
    }
    gain.connect(this.out);
    this.sources.add(source);
    source.onended = () => {
      this.sources.delete(source);
      source.disconnect();
      filter?.disconnect();
      gain.disconnect();
    };
    if (offset === undefined) {
      source.start(time);
    } else {
      source.start(time, offset);
    }
    source.stop(time + duration + 0.015);
  }
}

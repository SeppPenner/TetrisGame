import { describe, expect, it } from 'vitest';
import { MAX_MUSIC_BPM, MUSIC_BPM, SCORE, STEPS_PER_BAR, midiToFrequency, musicTempo } from '../../src/audio/music';

describe('music', () => {
  it('converts MIDI notes to equal-tempered frequencies', () => {
    expect(midiToFrequency(69)).toBeCloseTo(440);
    expect(midiToFrequency(81)).toBeCloseTo(880);
    expect(midiToFrequency(60)).toBeCloseTo(261.63, 1);
  });

  it('keeps every note in time and in the supported register', () => {
    expect(SCORE).toHaveLength(8);
    for (const bar of SCORE) {
      expect(bar.bass).toBeGreaterThanOrEqual(28);
      expect(bar.bass).toBeLessThan(49);
      expect(bar.chord).toHaveLength(4);
      expect(new Set(bar.chord).size).toBe(4);
      expect(bar.lead.length).toBeGreaterThan(0);
      let end = 0;
      for (const [step, pitch, length] of bar.lead) {
        expect(step).toBeGreaterThanOrEqual(end);
        expect(pitch).toBeGreaterThanOrEqual(60);
        expect(pitch).toBeLessThanOrEqual(90);
        expect(length).toBeGreaterThan(0);
        end = step + length;
        expect(end).toBeLessThanOrEqual(STEPS_PER_BAR);
      }
    }
  });

  it('plays faster with levels or stack pressure, within the tempo limit', () => {
    expect(musicTempo(1, 0)).toBe(MUSIC_BPM);
    expect(musicTempo(1, 10)).toBe(MUSIC_BPM);
    expect(musicTempo(5, 0)).toBeGreaterThan(MUSIC_BPM);
    expect(musicTempo(1, 17)).toBeGreaterThan(MUSIC_BPM);
    expect(musicTempo(200, 39)).toBe(MAX_MUSIC_BPM);
  });
});

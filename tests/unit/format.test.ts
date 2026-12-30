import { describe, expect, it } from 'vitest';
import { language, setLanguage } from '../../src/i18n/i18n';
import { formatInteger, formatTime } from '../../src/ui/format';

describe('formatTime', () => {
  it('shows minutes, seconds and hundredths', () => {
    expect(formatTime(0)).toBe('0:00.00');
    expect(formatTime(83.456)).toBe('1:23.45');
    expect(formatTime(59.999)).toBe('0:59.99');
    expect(formatTime(600)).toBe('10:00.00');
    let seconds = 0;
    for (let step = 0; step < 60; step++) {
      seconds += 1 / 60;
    }
    expect(formatTime(seconds)).toBe('0:01.00');
  });

  it('shows a placeholder without a valid time', () => {
    for (const value of [null, undefined, -1, Number.NaN, Infinity, 1e308, 1e14]) {
      expect(formatTime(value)).toBe('-:--.--');
    }
  });
});

describe('formatInteger', () => {
  it('groups digits in the chosen language', () => {
    expect(formatInteger(1234567, 'de')).toBe('1.234.567');
    expect(formatInteger(1234567, 'en')).toBe('1,234,567');
    const previous = language();
    try {
      setLanguage('en');
      expect(formatInteger(1500)).toBe('1,500');
    } finally {
      setLanguage(previous);
    }
  });
});

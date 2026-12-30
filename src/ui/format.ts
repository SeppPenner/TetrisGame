import { language, type Language } from '../i18n/i18n';

const integers = {
  de: new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }),
  en: new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }),
};

/** Elapsed time in minutes, seconds and truncated hundredths. */
export function formatTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '-:--.--';
  }
  const totalCentis = Math.floor(seconds * 100 + 1e-6);
  const minutes = Math.floor(totalCentis / 6000);
  const secs = Math.floor((totalCentis % 6000) / 100);
  const centis = totalCentis % 100;
  return `${minutes}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

export function formatInteger(value: number, lang: Language = language()): string {
  return integers[lang].format(value);
}

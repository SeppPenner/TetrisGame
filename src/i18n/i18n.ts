import { SPRINT_LINES } from '../core/constants';
import type { MatchMode } from '../core/modes';
import { STRINGS, type TextKey } from './strings';

export type Language = 'de' | 'en';
export const LANGUAGES: readonly Language[] = ['de', 'en'];
export type { TextKey };

let current: Language = 'de';

export function isLanguage(value: unknown): value is Language {
  return value === 'de' || value === 'en';
}

export function language(): Language {
  return current;
}

export function setLanguage(next: Language): void {
  current = next;
}

export function detectLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLanguage(base)) {
      return base;
    }
  }
  return 'en';
}

export function placeholders(text: string): string[] {
  return Array.from(text.matchAll(/\{(\w+)\}/g), (match) => match[1]!).sort();
}

export function t(key: TextKey, values: Readonly<Record<string, string | number>> = {}, lang: Language = current): string {
  return STRINGS[key][lang].replace(/\{(\w+)\}/g, (match, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : match));
}

/** Custom worlds can use their identifier if they have no translation. */
export function worldName(id: string, lang: Language = current): string {
  const key = `world.${id}`;
  return Object.hasOwn(STRINGS, key) ? t(key as TextKey, {}, lang) : id;
}

export function modeName(mode: MatchMode, lang: Language = current): string {
  return t(`mode.${mode}`, {}, lang);
}

export function modeDescription(mode: MatchMode, lang: Language = current): string {
  return t(`mode.${mode}.description`, { lines: SPRINT_LINES }, lang);
}

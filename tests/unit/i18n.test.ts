import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { TEXTS_END, TEXTS_START, textsTable, withTexts } from '../../scripts/i18nTable';
import { DIFFICULTIES } from '../../src/core/ai';
import { SPRINT_LINES } from '../../src/core/constants';
import { MATCH_MODES } from '../../src/core/modes';
import { WORLDS } from '../../src/core/worldData';
import {
  LANGUAGES, detectLanguage, isLanguage, language, modeDescription, modeName, placeholders, setLanguage, t, worldName,
} from '../../src/i18n/i18n';
import { STRINGS, type TextKey } from '../../src/i18n/strings';
import { outcomeKey } from '../../src/ui/hud';

const root = fileURLToPath(new URL('../../', import.meta.url));
const keys = Object.keys(STRINGS) as TextKey[];
const stringsPath = join(root, 'src', 'i18n', 'strings.ts');
const indexPath = join(root, 'index.html');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    return /\.(ts|css|html)$/.test(path) && path !== stringsPath ? [path] : [];
  });
}

describe('the text table', () => {
  it('uses the English title and description in the static page', () => {
    const index = readFileSync(indexPath, 'utf8');
    expect(index.match(/<title>([^<]*)<\/title>/)?.[1]).toBe(STRINGS['app.title'].en);
    expect(index.match(/<meta\s+name="description"\s+content="([^"]*)"/)?.[1]).toBe(STRINGS['app.description'].en);
  });

  it('has a nonempty, trimmed German and English translation for every key', () => {
    for (const key of keys) {
      for (const lang of LANGUAGES) {
        const text = STRINGS[key][lang];
        expect(text.trim().length, `${key} ${lang}`).toBeGreaterThan(0);
        expect(text, `${key} ${lang}`).toBe(text.trim());
        expect(text, `${key} ${lang}`).not.toMatch(/[\u2013\u2014]/);
      }
    }
  });

  it('uses the same placeholders in both languages', () => {
    for (const key of keys) {
      expect(placeholders(STRINGS[key].de), key).toEqual(placeholders(STRINGS[key].en));
    }
  });

  it('names every world and describes every mode in both languages', () => {
    for (const lang of LANGUAGES) {
      for (const { id } of WORLDS) {
        expect(worldName(id, lang)).not.toBe(id);
      }
      for (const mode of MATCH_MODES) {
        expect(modeName(mode, lang)).not.toBe('');
        expect(modeDescription(mode, lang)).not.toBe('');
        expect(placeholders(modeDescription(mode, lang))).toEqual([]);
      }
    }
    expect(worldName('test-world')).toBe('test-world');
  });

  it('uses every text somewhere in the game', () => {
    const computed = new Set([
      ...WORLDS.map(({ id }) => `world.${id}`),
      ...MATCH_MODES.flatMap((mode) => [`mode.${mode}`, `mode.${mode}.description`]),
      ...DIFFICULTIES.map((difficulty) => `difficulty.${difficulty}`),
      ...LANGUAGES.map((lang) => `language.${lang}`),
      'quality.high', 'quality.low',
    ]);
    const source = [...sourceFiles(join(root, 'src')), indexPath].map((path) => readFileSync(path, 'utf8')).join('\n');
    for (const key of keys) {
      expect(computed.has(key) || source.includes(`'${key}'`) || source.includes(`"${key}"`), key).toBe(true);
    }
  });

  it('keeps German text in the translation table', () => {
    const german = keys.map((key) => STRINGS[key])
      .filter(({ de, en }) => de !== en && de.replace(/\{\w+\}/g, '').trim().length >= 4)
      .map(({ de }) => new RegExp(`(^|[^\\p{L}])${de.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u'));
    for (const path of [...sourceFiles(join(root, 'src')), indexPath]) {
      const content = readFileSync(path, 'utf8');
      expect(content, relative(root, path)).not.toMatch(/[äöüÄÖÜß]/);
      for (const pattern of german) {
        expect(content, `${relative(root, path)} ${pattern.source}`).not.toMatch(pattern);
      }
    }
  });

  it('is included in the README, run npm run i18n:readme after a change', () => {
    const readme = readFileSync(join(root, 'README.md'), 'utf8');
    expect(withTexts(readme, STRINGS)).toBe(readme);
  });

  it('escapes table cells and replaces only the marked section', () => {
    const strings = { 'a.b': { de: 'Ja | Nein', en: 'Yes\nNo' } };
    const table = '| Key | Deutsch | English |\n| --- | --- | --- |\n| `a.b` | Ja \\| Nein | Yes<br>No |';
    expect(textsTable(strings)).toBe(table);
    const readme = `intro\n${TEXTS_START}\nold\n${TEXTS_END}\noutro`;
    const expected = readme.replace('old', table);
    expect(withTexts(readme, strings)).toBe(expected);
    expect(withTexts(readme.replace(/\n/g, '\r\n'), strings)).toBe(expected.replace(/\n/g, '\r\n'));
  });

  it('rejects missing, reversed or repeated markers', () => {
    for (const readme of ['', TEXTS_START, `${TEXTS_END}\n${TEXTS_START}`, `${TEXTS_START}\n${TEXTS_START}\n${TEXTS_END}`]) {
      expect(() => withTexts(readme, {})).toThrow('exactly one pair of markers');
    }
  });
});

describe('translating', () => {
  const initial = language();
  afterEach(() => setLanguage(initial));

  it('labels Battle draws distinctly from losses in both languages', () => {
    const draw = outcomeKey({ mode: 'battle', winnerId: null }, 0);
    expect(t(draw, {}, 'de')).toBe('Unentschieden');
    expect(t(draw, {}, 'en')).toBe('Draw');
    expect(outcomeKey({ mode: 'battle', winnerId: 1 }, 0)).toBe('hud.gameOver');
    expect(outcomeKey({ mode: 'marathon', winnerId: null }, 0)).toBe('hud.gameOver');
  });

  it('fills only supplied placeholders, preserving repeated names when it lists them', () => {
    expect(t('hud.progress', { lines: 12, target: SPRINT_LINES }, 'de')).toBe('12 / 40');
    expect(t('hud.progress', { lines: 0 }, 'en')).toBe('0 / {target}');
    expect(t('hud.progress', Object.create({ lines: 12 }), 'en')).toBe('{lines} / {target}');
    expect(placeholders('{b} {a} {b}')).toEqual(['a', 'b', 'b']);
  });

  it('speaks the selected language and detects the first supported preference', () => {
    setLanguage('en');
    expect(language()).toBe('en');
    expect(t('menu.controls')).toBe('Controls');
    setLanguage('de');
    expect(t('menu.controls')).toBe('Steuerung');
    expect(detectLanguage(['DE-at', 'en'])).toBe('de');
    expect(detectLanguage(['fr-FR', 'en-GB', 'de'])).toBe('en');
    expect(detectLanguage(['fr', 'it'])).toBe('en');
    expect(detectLanguage([])).toBe('en');
    expect(isLanguage('de')).toBe(true);
    expect(isLanguage('fr')).toBe(false);
    expect(isLanguage(null)).toBe(false);
  });
});

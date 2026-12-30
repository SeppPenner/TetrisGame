/** The generated section of the README uses these markers. */
export const TEXTS_START = '<!-- texts:start -->';
export const TEXTS_END = '<!-- texts:end -->';

type Strings = Readonly<Record<string, { readonly de: string; readonly en: string }>>;

function cell(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

export function textsTable(strings: Strings): string {
  const rows = Object.entries(strings).map(([key, text]) => `| \`${key}\` | ${cell(text.de)} | ${cell(text.en)} |`);
  return ['| Key | Deutsch | English |', '| --- | --- | --- |', ...rows].join('\n');
}

/** Replaces the marked content and preserves everything around it. */
export function withTexts(readme: string, strings: Strings): string {
  const start = readme.indexOf(TEXTS_START);
  const end = readme.indexOf(TEXTS_END);
  if (start < 0 || end < start || start !== readme.lastIndexOf(TEXTS_START) || end !== readme.lastIndexOf(TEXTS_END)) {
    throw new Error(`The README needs exactly one pair of markers ${TEXTS_START} and ${TEXTS_END} in that order`);
  }
  const eol = readme.includes('\r\n') ? '\r\n' : '\n';
  return `${readme.slice(0, start + TEXTS_START.length)}${eol}${textsTable(strings).replace(/\n/g, eol)}${eol}${readme.slice(end)}`;
}

import { readFileSync, writeFileSync } from 'node:fs';
import { STRINGS } from '../src/i18n/strings.ts';
import { withTexts } from './i18nTable.ts';

const path = new URL('../README.md', import.meta.url);
const readme = readFileSync(path, 'utf8');
const updated = withTexts(readme, STRINGS);
if (updated === readme) {
  process.stdout.write('README.md is up to date\n');
} else {
  writeFileSync(path, updated);
  process.stdout.write('README.md updated\n');
}

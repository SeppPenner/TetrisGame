import { DIFFICULTIES, type Difficulty } from '../core/ai';
import { MAX_START_LEVEL } from '../core/constants';
import type { Match } from '../core/match';
import { MATCH_MODES, type MatchMode } from '../core/modes';
import { WORLDS, type WorldId } from '../core/worldData';
import {
  LANGUAGES, detectLanguage, isLanguage, modeDescription, modeName, setLanguage, t, worldName,
  type Language, type TextKey,
} from '../i18n/i18n';
import type { RenderQuality } from '../render/GameRenderer';
import { formatInteger, formatTime } from './format';
import { outcomeKey } from './hud';
import { browserStorage, recordFor, recordKey, type MatchRecord, type RecordResult } from './records';

export interface MatchSettings {
  world: WorldId;
  mode: MatchMode;
  difficulty: Difficulty;
  startLevel: number;
  quality: RenderQuality;
  language: Language;
}

export interface ScreenHandlers {
  onStart(settings: MatchSettings): void;
  onResume(): void;
  onRestart(): void;
  onMenu(): void;
  onToggleMute(): boolean;
  onQuality(quality: RenderQuality): void;
  onWorld(world: WorldId): void;
  onMode(mode: MatchMode): void;
  onLanguage(language: Language): void;
  onInteract(): void;
}

const SETTINGS_KEY = 'tetrisgame.settings';
const LEVEL_OPTIONS = [1, 5, 10];
const QUALITIES: readonly RenderQuality[] = ['high', 'low'];
const storage = browserStorage();

export function loadSettings(): MatchSettings {
  const preferred = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
  const defaults: MatchSettings = {
    world: 'sky-islands',
    mode: 'marathon',
    difficulty: 'normal',
    startLevel: 1,
    quality: 'high',
    language: detectLanguage(preferred),
  };
  try {
    const stored = JSON.parse(storage.getItem(SETTINGS_KEY) ?? '{}') as Partial<MatchSettings> | null;
    const startLevel = stored?.startLevel;
    return {
      world: WORLDS.find(({ id }) => id === stored?.world)?.id ?? defaults.world,
      mode: MATCH_MODES.find((mode) => mode === stored?.mode) ?? defaults.mode,
      difficulty: DIFFICULTIES.find((difficulty) => difficulty === stored?.difficulty) ?? defaults.difficulty,
      startLevel: typeof startLevel === 'number' && Number.isInteger(startLevel) && startLevel >= 1 && startLevel <= MAX_START_LEVEL
        ? startLevel : defaults.startLevel,
      quality: stored?.quality === 'low' ? 'low' : defaults.quality,
      language: isLanguage(stored?.language) ? stored.language : defaults.language,
    };
  } catch {
    return defaults;
  }
}

function recordSummary(mode: MatchMode, record: MatchRecord): string {
  const parts: string[] = [];
  if (mode === 'marathon' && record.bestScore !== null) {
    parts.push(t('results.bestScore', { value: formatInteger(record.bestScore) }));
  }
  if (mode === 'marathon' && record.bestLines !== null) {
    parts.push(t('results.bestLines', { value: formatInteger(record.bestLines) }));
  }
  if (mode === 'battle' && record.wins > 0) {
    parts.push(t('results.wins', { value: formatInteger(record.wins) }));
  }
  if (mode !== 'marathon' && record.bestTime !== null) {
    parts.push(t('results.bestTime', { value: formatTime(record.bestTime) }));
  }
  return parts.join(' · ');
}

function option(key: keyof MatchSettings, label: TextKey): string {
  return `<div class="option" data-option="${key}">
    <span class="option-label" id="option-${key}" data-text="${label}"></span>
    <div class="segmented ${key === 'startLevel' ? 'level' : key}" role="group" aria-labelledby="option-${key}"></div>
  </div>`;
}

function helpRow(action: TextKey, keys: readonly string[]): string {
  return `<tr><th scope="row" data-text="${action}"></th><td>${keys.map((key) => {
    return key.startsWith('help.') ? `<kbd data-text="${key}"></kbd>` : `<kbd>${key}</kbd>`;
  }).join(' ')}</td></tr>`;
}

const SOUND_ON = '<path d="M3 9v6h4l5 4V5L7 9H3Zm13 0a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/>';
const SOUND_OFF = '<path d="M3 9v6h4l5 4V5L7 9H3Zm13 1 5 5m0-5-5 5"/>';

/** Title menu, controls overlay, pause menu and results. */
export class Screens {
  settings: MatchSettings;
  private readonly menu: HTMLElement;
  private readonly pause: HTMLDialogElement;
  private readonly results: HTMLDialogElement;
  private readonly help: HTMLDialogElement;
  private readonly mute: HTMLButtonElement;
  private readonly modeDetail: HTMLElement;
  private readonly menuRecord: HTMLElement;
  private readonly choices: Record<keyof MatchSettings, HTMLElement>;
  private readonly localized: readonly HTMLElement[];
  private returnFocus: HTMLElement | null = null;

  constructor(private readonly parent: HTMLElement, private readonly handlers: ScreenHandlers) {
    this.settings = loadSettings();
    setLanguage(this.settings.language);

    this.menu = document.createElement('section');
    this.menu.className = 'screen menu';
    this.menu.dataset.testid = 'menu';
    this.menu.setAttribute('aria-labelledby', 'menu-title');
    const title = t('app.title');
    const gameStart = title.indexOf('Game');
    this.menu.innerHTML = `
      <div class="menu-panel">
        <div class="menu-settings">
          <header class="menu-heading">
            <h1 class="logo" id="menu-title" aria-label="${title}">
              <span class="logo-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
              <span class="logo-word"><span class="logo-tetris">${title.slice(0, gameStart)}</span><span class="logo-game">${title.slice(gameStart)}</span></span>
            </h1>
            <p class="menu-subtitle" data-text="menu.subtitle"></p>
          </header>
          <div class="menu-mode">
            ${option('mode', 'menu.mode')}
            <p class="mode-detail" aria-live="polite"></p>
          </div>
          <div class="menu-world">
            <h2 class="option-label" id="option-world" data-text="menu.world"></h2>
            <div class="worlds" role="group" aria-labelledby="option-world"></div>
          </div>
          <div class="options">
            ${option('difficulty', 'menu.difficulty')}
            ${option('startLevel', 'menu.level')}
            ${option('quality', 'menu.graphics')}
            ${option('language', 'menu.language')}
          </div>
          <div class="menu-record" hidden></div>
        </div>
        <div class="menu-actions">
          <button type="button" class="btn primary start" data-testid="start">
            <span data-text="menu.start"></span><span aria-hidden="true">→</span>
          </button>
          <button type="button" class="btn show-help" data-text="menu.controls" aria-haspopup="dialog"></button>
        </div>
      </div>`;
    this.modeDetail = this.menu.querySelector('.mode-detail')!;
    this.menuRecord = this.menu.querySelector('.menu-record')!;

    this.pause = document.createElement('dialog');
    this.pause.className = 'screen overlay';
    this.pause.dataset.testid = 'pause';
    this.pause.setAttribute('aria-labelledby', 'pause-title');
    this.pause.innerHTML = `
      <div class="card pause-card">
        <h2 id="pause-title" data-text="pause.title"></h2>
        <button type="button" class="btn primary resume" data-text="pause.resume" autofocus></button>
        <button type="button" class="btn restart" data-text="pause.restart"></button>
        <button type="button" class="btn to-menu" data-text="pause.mainMenu"></button>
      </div>`;

    this.results = document.createElement('dialog');
    this.results.className = 'screen overlay';
    this.results.dataset.testid = 'results';
    this.results.setAttribute('aria-labelledby', 'results-title');
    this.results.innerHTML = `
      <div class="card results-card">
        <h2 id="results-title"></h2>
        <div class="record-badge" data-testid="record" data-text="results.newRecord" hidden></div>
        <table class="results-table"><tbody></tbody></table>
        <p class="result-record hint" hidden></p>
        <div class="buttons">
          <button type="button" class="btn primary again" data-testid="again" data-text="results.again" autofocus></button>
          <button type="button" class="btn to-menu" data-text="pause.mainMenu"></button>
        </div>
      </div>`;

    this.help = document.createElement('dialog');
    this.help.className = 'screen overlay help';
    this.help.dataset.testid = 'help';
    this.help.setAttribute('aria-labelledby', 'help-title');
    this.help.innerHTML = `
      <div class="card help-card">
        <h2 id="help-title" data-text="menu.controls" tabindex="-1" autofocus></h2>
        <table class="help-table"><tbody>
          ${helpRow('help.move', ['←', '→', 'A', 'D'])}
          ${helpRow('help.softDrop', ['↓', 'S'])}
          ${helpRow('help.hardDrop', ['help.spaceKey'])}
          ${helpRow('help.rotateCw', ['↑', 'X', 'W'])}
          ${helpRow('help.rotateCcw', ['Z', 'Y', 'help.controlKey'])}
          ${helpRow('help.hold', ['C', 'help.shiftKey'])}
          ${helpRow('help.pause', ['Esc', 'P'])}
          ${helpRow('help.sound', ['M'])}
          ${helpRow('help.restart', ['R'])}
          ${helpRow('help.start', ['help.enterKey'])}
        </tbody></table>
        <p class="hint" data-text="help.gamepad"></p>
        <button type="button" class="btn primary close-help" data-text="help.close"></button>
      </div>`;

    this.mute = document.createElement('button');
    this.mute.type = 'button';
    this.mute.className = 'mute-button';
    this.mute.addEventListener('pointerdown', (event) => {
      if (this.pause.open || this.results.open) {
        event.preventDefault();
      }
    });
    this.mute.addEventListener('click', (event) => {
      if (event.detail > 0 && !this.pause.open && !this.results.open) {
        this.mute.blur();
      }
      this.handlers.onInteract();
      this.setMuted(this.handlers.onToggleMute());
    });
    this.setMuted(false);

    parent.tabIndex = -1;
    parent.append(this.menu, this.pause, this.results, this.help, this.mute);
    this.localized = [this.menu, this.pause, this.results, this.help].flatMap((screen) =>
      Array.from(screen.querySelectorAll<HTMLElement>('[data-text]')),
    );
    this.choices = {
      world: this.menu.querySelector('.worlds')!,
      mode: this.menu.querySelector('.mode')!,
      difficulty: this.menu.querySelector('.difficulty')!,
      startLevel: this.menu.querySelector('.level')!,
      quality: this.menu.querySelector('.quality')!,
      language: this.menu.querySelector('.language')!,
    };

    this.buildChoices('world', WORLDS.map(({ id }) => id), worldName, (next) => handlers.onWorld(next));
    this.buildChoices('mode', MATCH_MODES, modeName, (next) => handlers.onMode(next));
    this.buildChoices('difficulty', DIFFICULTIES, (value) => t(`difficulty.${value}`));
    this.buildChoices('quality', QUALITIES, (value) => t(`quality.${value}`), (next) => handlers.onQuality(next));
    this.buildChoices('language', LANGUAGES, (value) => t(`language.${value}`), (next) => {
      this.localize();
      this.handlers.onLanguage(next);
    });
    this.buildLevels();
    this.wire();
    this.localize();
    this.refreshMenu();
  }

  private buildChoices<K extends keyof MatchSettings>(
    key: K, options: readonly MatchSettings[K][], label: (value: MatchSettings[K]) => string,
    change?: (value: MatchSettings[K]) => void,
  ): void {
    const group = this.choices[key];
    group.replaceChildren(...options.map((value) => {
      const button = document.createElement('button');
      button.type = 'button';
      if (key === 'world') {
        button.className = 'world';
        button.dataset.id = String(value);
        button.innerHTML = '<span class="world-art" aria-hidden="true"><i></i><i></i><i></i></span>';
      } else {
        button.dataset.value = String(value);
      }
      const name = document.createElement('span');
      name.className = 'choice-text';
      name.textContent = label(value);
      button.appendChild(name);
      button.addEventListener('click', () => {
        this.handlers.onInteract();
        const changed = this.settings[key] !== value;
        this.settings[key] = value;
        storage.setItem(SETTINGS_KEY, JSON.stringify({ ...loadSettings(), [key]: value }));
        if (changed) {
          change?.(value);
        }
        this.refreshMenu();
      });
      return button;
    }));
  }

  private buildLevels(): void {
    const selected = this.settings.startLevel;
    const levels = [...new Set([...LEVEL_OPTIONS, selected])].sort((a, b) => a - b);
    const group = this.choices.startLevel;
    if (group.children.length !== levels.length || levels.some((level, index) => {
      return (group.children[index] as HTMLElement | undefined)?.dataset.value !== String(level);
    })) {
      this.buildChoices('startLevel', levels, String);
    }
  }

  private refreshMenu(): void {
    for (const key of Object.keys(this.choices) as (keyof MatchSettings)[]) {
      const value = String(this.settings[key]);
      for (const button of this.choices[key].querySelectorAll('button')) {
        const selected = (button.dataset.value ?? button.dataset.id) === value;
        button.classList.toggle(key === 'world' ? 'selected' : 'active', selected);
        button.setAttribute('aria-pressed', String(selected));
      }
    }
    this.menu.querySelector<HTMLElement>('[data-option="difficulty"]')!.hidden = this.settings.mode !== 'battle';
    this.menu.querySelector<HTMLElement>('[data-option="startLevel"]')!.hidden = this.settings.mode !== 'marathon';
    this.modeDetail.textContent = modeDescription(this.settings.mode);
    const record = recordFor(recordKey(this.settings.mode, this.settings.difficulty, this.settings.startLevel), storage);
    const summary = recordSummary(this.settings.mode, record);
    this.menuRecord.textContent = summary;
    this.menuRecord.hidden = summary.length === 0;
  }

  private localize(): void {
    setLanguage(this.settings.language);
    for (const node of this.localized) {
      node.textContent = t(node.dataset.text as TextKey);
    }
    for (const { id } of WORLDS) {
      this.choices.world.querySelector(`[data-id="${id}"] .choice-text`)!.textContent = worldName(id);
    }
    for (const mode of MATCH_MODES) {
      this.choices.mode.querySelector(`[data-value="${mode}"] .choice-text`)!.textContent = modeName(mode);
    }
    for (const group of ['difficulty', 'quality', 'language'] as const) {
      for (const button of this.choices[group].querySelectorAll('button')) {
        button.querySelector('.choice-text')!.textContent = t(`${group}.${button.dataset.value}` as TextKey);
      }
    }
    this.mute.setAttribute('aria-label', t('menu.sound'));
    this.mute.title = t('menu.sound');
  }

  private wire(): void {
    this.menu.querySelector('.start')!.addEventListener('click', () => {
      this.handlers.onInteract();
      this.handlers.onStart({ ...this.settings });
    });
    this.menu.querySelector('.show-help')!.addEventListener('click', () => {
      this.handlers.onInteract();
      this.help.showModal();
      this.help.scrollTop = 0;
    });
    this.help.querySelector('.close-help')!.addEventListener('click', () => {
      this.handlers.onInteract();
      this.closeHelp();
    });
    this.help.addEventListener('click', (event) => {
      if (event.target === this.help) {
        this.closeHelp();
      }
    });
    this.pause.querySelector('.resume')!.addEventListener('click', () => this.handlers.onResume());
    this.pause.querySelector('.restart')!.addEventListener('click', () => this.handlers.onRestart());
    this.pause.querySelector('.to-menu')!.addEventListener('click', () => this.handlers.onMenu());
    this.results.querySelector('.again')!.addEventListener('click', () => this.handlers.onRestart());
    this.results.querySelector('.to-menu')!.addEventListener('click', () => this.handlers.onMenu());
    for (const dialog of [this.pause, this.results]) {
      dialog.addEventListener('cancel', (event) => event.preventDefault());
      dialog.addEventListener('keydown', (event) => {
        if (event.key !== 'Tab') {
          return;
        }
        const buttons = dialog.querySelectorAll('button');
        const first = buttons[0]!;
        const last = buttons[buttons.length - 1]!;
        if (document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      });
    }
  }

  /** Applies per-visit overrides. An explicit menu choice can replace and save one. */
  applySettings(overrides: Partial<MatchSettings>): void {
    const previousLanguage = this.settings.language;
    this.settings = { ...this.settings, ...overrides };
    this.buildLevels();
    if (previousLanguage !== this.settings.language) {
      this.localize();
      this.handlers.onLanguage(this.settings.language);
    }
    this.refreshMenu();
  }

  get helpOpen(): boolean {
    return this.help.open;
  }

  closeHelp(): void {
    this.help.close();
  }

  setMuted(muted: boolean): void {
    this.mute.classList.toggle('muted', muted);
    this.mute.setAttribute('aria-pressed', String(!muted));
    this.mute.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${muted ? SOUND_OFF : SOUND_ON}</svg>`;
  }

  hideAll(): void {
    this.closeHelp();
    this.menu.classList.add('hidden');
    this.closeMatchDialog(this.pause);
    this.closeMatchDialog(this.results);
  }

  showMenu(): void {
    this.hideAll();
    this.refreshMenu();
    this.menu.classList.remove('hidden');
    if (document.activeElement === this.parent) {
      this.menu.querySelector<HTMLButtonElement>('.start')?.focus();
    }
  }

  showPause(visible: boolean): void {
    if (visible) {
      this.openMatchDialog(this.pause);
    } else {
      this.closeMatchDialog(this.pause);
    }
  }

  private openMatchDialog(dialog: HTMLDialogElement): void {
    this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Keep sound inside the modal so it remains reachable when the page is inert.
    dialog.append(this.mute);
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  private closeMatchDialog(dialog: HTMLDialogElement): void {
    if (!dialog.open) {
      return;
    }
    dialog.close();
    this.help.after(this.mute);
    const target = this.returnFocus;
    this.returnFocus = null;
    if (target && target !== document.body && target.getClientRects().length > 0) {
      target.focus({ preventScroll: true });
    } else {
      this.parent.focus({ preventScroll: true });
    }
  }

  showResults(match: Match, playerId: number | null, record: RecordResult | null = null): void {
    this.hideAll();
    const player = match.wells.find((well) => well.id === playerId);
    const won = player !== undefined && match.winnerId === playerId;
    const title = this.results.querySelector('h2')!;
    const key = !player ? 'results.title' : won && match.mode === 'sprint' ? 'results.sprintWin' : outcomeKey(match, player.id);
    title.textContent = t(key);
    title.classList.toggle('champion', won);
    const body = this.results.querySelector('tbody')!;
    body.replaceChildren();
    if (player) {
      const stats: [TextKey, string][] = [
        ['hud.score', formatInteger(player.score)],
        ['hud.lines', formatInteger(player.lines)],
        ['hud.level', formatInteger(player.level)],
        ['hud.time', formatTime(player.finishTime ?? match.time)],
        ['results.maxCombo', formatInteger(player.maxCombo)],
      ];
      if (match.mode === 'battle') {
        stats.push(['results.attackSent', formatInteger(player.attackSent)]);
      }
      for (const [key, value] of stats) {
        const row = body.insertRow();
        const label = document.createElement('th');
        label.scope = 'row';
        label.textContent = t(key);
        row.appendChild(label);
        row.insertCell().textContent = value;
      }
    }
    this.results.querySelector<HTMLElement>('.record-badge')!.hidden = !(record?.newScore || record?.newLines || record?.newTime);
    const hint = this.results.querySelector<HTMLElement>('.result-record')!;
    hint.textContent = record ? recordSummary(match.mode, record.record) : '';
    hint.hidden = hint.textContent.length === 0;
    this.openMatchDialog(this.results);
  }
}

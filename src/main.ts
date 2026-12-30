import './styles.css';
import { Game } from './game/Game';
import { readOptions } from './game/options';
import { setLanguage, t } from './i18n/i18n';
import { loadSettings } from './ui/screens';

function webglAvailable(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

function showFatal(root: HTMLElement, message: string): void {
  const panel = document.createElement('div');
  const title = document.createElement('h1');
  const details = document.createElement('p');
  panel.className = 'fatal';
  panel.setAttribute('role', 'alert');
  title.textContent = t('app.title');
  details.textContent = message;
  panel.append(title, details);
  root.replaceChildren(panel);
}

function boot(root: HTMLElement): void {
  const options = readOptions(new URLSearchParams(window.location.search));
  const lang = options.settings?.language ?? loadSettings().language;
  setLanguage(lang);
  document.documentElement.lang = lang;
  document.title = t('app.title');
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('app.description'));
  if (!webglAvailable()) {
    showFatal(root, t('app.noWebgl'));
    return;
  }

  const loading = document.createElement('div');
  loading.className = 'loading';
  loading.setAttribute('role', 'status');
  const spinner = document.createElement('div');
  spinner.className = 'spinner';
  spinner.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.textContent = t('app.loading');
  loading.append(spinner, label);
  root.appendChild(loading);
  // Give the browser a paint before building the 3D world.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    try {
      const game = new Game(root, options);
      loading.remove();
      game.start();
    } catch (error) {
      console.error(error);
      showFatal(root, t('app.crashed'));
    }
  }));
}

const root = document.getElementById('app');
if (root) {
  boot(root);
}

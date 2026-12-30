import { BOARD, SPRINT_LINES } from '../core/constants';
import type { MatchEvent } from '../core/events';
import type { Match } from '../core/match';
import type { PieceType } from '../core/pieces';
import type { ClearInfo } from '../core/scoring';
import { t, type TextKey } from '../i18n/i18n';
import { layoutForElement } from '../render/camera';
import { formatInteger, formatTime } from './format';
import { piecePreviewSvg } from './piecePreview';

const NEXT_SLOTS = BOARD.nextCount;
const BANNER_SECONDS = 1.2;
const COUNTDOWN_GO_SECONDS = 0.65;
const SPIN_KEYS = ['hud.spin', 'hud.spinSingle', 'hud.spinDouble', 'hud.spinTriple'] as const;

interface Banner {
  key: TextKey;
  values?: Readonly<Record<string, number>>;
  kind?: 'good' | 'warning';
  celebration?: boolean;
}

function setText(node: Node, value: string): void {
  if (node.textContent !== value) {
    node.textContent = value;
  }
}

export function outcomeKey(match: Pick<Match, 'mode' | 'winnerId'>, playerId: number): TextKey {
  if (match.mode === 'battle' && match.winnerId === null) {
    return 'hud.draw';
  }
  return match.winnerId === playerId ? 'hud.win' : 'hud.gameOver';
}

function clearBanners(info: ClearInfo): Banner[] {
  const banners: Banner[] = [];
  if (info.spin === 'mini') {
    banners.push({ key: 'hud.spinMini', celebration: true });
  } else if (info.spin === 'full') {
    banners.push({ key: SPIN_KEYS[info.lines] ?? SPIN_KEYS[0], celebration: true });
  } else if (info.lines === 4) {
    banners.push({ key: 'hud.clearFour', celebration: true });
  }
  if (info.perfect) {
    banners.push({ key: 'hud.perfect', kind: 'good', celebration: true });
  }
  if (info.backToBack) {
    banners.push({ key: 'hud.backToBack' });
  }
  if (info.combo > 0) {
    banners.push({ key: 'hud.combo', values: { count: info.combo + 1 } });
  }
  return banners;
}

/** The match overlay. Match events drive its transient messages. */
export class Hud {
  readonly root: HTMLElement;
  private readonly score: HTMLElement;
  private readonly lines: HTMLElement;
  private readonly level: HTMLElement;
  private readonly time: HTMLElement;
  private readonly hold: HTMLElement;
  private readonly holdPiece: HTMLElement;
  private readonly nextPieces: readonly HTMLElement[];
  private readonly opponent: HTMLElement;
  private readonly opponentLines: HTMLElement;
  private readonly incoming: HTMLElement;
  private readonly autopilot: HTMLElement;
  private readonly countdown: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly labels: readonly HTMLElement[];
  private held: PieceType | null = null;
  private readonly queued: (PieceType | null)[] = Array.from({ length: NEXT_SLOTS }, () => null);
  private activeMatch: Match | null = null;
  private playerId: number | null = null;
  private bannerData: Banner[] = [];
  private bannerTime = 0;
  private countdownValue = 0;
  private countdownTime = 0;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud hidden';
    this.root.dataset.testid = 'hud';
    this.root.innerHTML = `
      <dl class="hud-stats hud-glass">
        <div><dt data-text="hud.score"></dt><dd data-testid="score"></dd></div>
        <div><dt data-text="hud.lines"></dt><dd data-testid="lines"></dd></div>
        <div><dt data-text="hud.level"></dt><dd data-testid="level"></dd></div>
        <div><dt data-text="hud.time"></dt><dd data-testid="time"></dd></div>
      </dl>
      <div class="hud-left">
        <div class="hud-hold hud-glass" data-testid="hold">
          <div class="hud-label" data-text="hud.hold"></div>
          <div class="hud-hold-piece"></div>
        </div>
        <div class="hud-autopilot hud-glass hidden" data-text="hud.autopilot"></div>
        <div class="hud-incoming hud-glass hidden"></div>
      </div>
      <div class="hud-next hud-glass" data-testid="next">
        <div class="hud-label" data-text="hud.next"></div>
        <ol>${Array.from({ length: NEXT_SLOTS }, () => '<li></li>').join('')}</ol>
      </div>
      <div class="hud-opponent hud-glass hidden" data-testid="opponent">
        <span class="hud-label" data-text="hud.opponent"></span>
        <span class="hud-opponent-lines"></span>
      </div>
      <div class="hud-countdown hidden" data-testid="countdown" role="status"></div>
      <div class="hud-banner hidden" data-testid="banner" role="status"></div>`;
    const node = (selector: string) => this.root.querySelector<HTMLElement>(selector)!;
    this.score = node('[data-testid="score"]');
    this.lines = node('[data-testid="lines"]');
    this.level = node('[data-testid="level"]');
    this.time = node('[data-testid="time"]');
    this.hold = node('.hud-hold');
    this.holdPiece = node('.hud-hold-piece');
    this.nextPieces = Array.from(this.root.querySelectorAll('.hud-next li'));
    this.opponent = node('.hud-opponent');
    this.opponentLines = node('.hud-opponent-lines');
    this.incoming = node('.hud-incoming');
    this.autopilot = node('.hud-autopilot');
    this.countdown = node('.hud-countdown');
    this.banner = node('.hud-banner');
    this.labels = Array.from(this.root.querySelectorAll('[data-text]'));
    parent.appendChild(this.root);
    new ResizeObserver(() => this.layout()).observe(this.root);
    this.localize();
  }

  show(match: Match): void {
    this.hide();
    this.activeMatch = match;
    this.root.classList.remove('hidden');
    this.layout();
    this.update(match, match.player?.id ?? null, 0);
    if (match.phase === 'countdown') {
      this.showCountdown(Math.ceil(match.countdown));
    }
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.countdown.classList.add('hidden');
    this.banner.classList.add('hidden');
    this.activeMatch = null;
    this.bannerData = [];
    this.bannerTime = 0;
    this.countdownTime = 0;
  }

  localize(): void {
    for (const label of this.labels) {
      setText(label, t(label.dataset.text as TextKey));
    }
    if (this.activeMatch) {
      this.update(this.activeMatch, this.playerId, 0);
    }
    if (!this.countdown.classList.contains('hidden')) {
      setText(this.countdown, this.countdownText());
    }
    this.writeBanner();
  }

  update(match: Match, playerId: number | null, dt: number): void {
    const player = match.wells.find((well) => well.id === playerId);
    if (!player || !this.activeMatch) {
      return;
    }
    this.playerId = playerId;
    setText(this.score, formatInteger(player.score));
    const lines = formatInteger(player.lines);
    setText(this.lines, match.mode === 'sprint' ? t('hud.progress', { lines, target: SPRINT_LINES }) : lines);
    setText(this.level, formatInteger(player.level));
    setText(this.time, formatTime(player.finishTime ?? match.time));
    if (player.hold !== this.held) {
      this.held = player.hold;
      this.holdPiece.innerHTML = piecePreviewSvg(player.hold);
    }
    this.hold.classList.toggle('unavailable', !player.canHold);
    const holdLabel = player.hold === null ? t('hud.emptyHold') : player.canHold ? undefined : t('hud.holdUnavailable');
    if (holdLabel === undefined && this.holdPiece.hasAttribute('aria-label')) {
      this.holdPiece.removeAttribute('aria-label');
    } else if (holdLabel !== undefined && this.holdPiece.getAttribute('aria-label') !== holdLabel) {
      this.holdPiece.setAttribute('aria-label', holdLabel);
    }
    this.nextPieces.forEach((slot, index) => {
      const piece = player.next[index] ?? null;
      if (piece !== this.queued[index]) {
        this.queued[index] = piece;
        slot.innerHTML = piecePreviewSvg(piece);
      }
    });

    const opponent = match.wells.find((well) => well.id !== playerId);
    this.opponent.classList.toggle('hidden', !opponent);
    if (opponent) {
      setText(this.opponentLines, t('hud.opponentLines', { lines: formatInteger(opponent.lines) }));
    }
    this.incoming.classList.toggle('hidden', player.pendingGarbage <= 0);
    if (player.pendingGarbage > 0) {
      setText(this.incoming, t('hud.pending', { lines: player.pendingGarbage }));
    }
    this.autopilot.classList.toggle('hidden', !player.autopilot);

    if (this.countdownTime > 0) {
      this.countdownTime -= dt;
      this.countdown.classList.toggle('hidden', this.countdownTime <= 0);
    }
    if (this.bannerTime > 0) {
      this.bannerTime -= dt;
      if (this.bannerTime <= 0) {
        this.bannerData = [];
        this.writeBanner();
      }
    }
  }

  onEvent(event: MatchEvent, match: Match, playerId: number | null): void {
    if (this.activeMatch !== match) {
      return;
    }
    switch (event.type) {
      case 'countdown':
        this.showCountdown(event.value);
        break;
      case 'clear':
        if (event.wellId === playerId) {
          this.showBanners(clearBanners(event.info));
        }
        break;
      case 'levelUp':
        if (event.wellId === playerId) {
          const level: Banner = { key: 'hud.levelUp', values: { level: event.level }, kind: 'good' };
          this.showBanners([...this.bannerData.filter((banner) => banner.key !== level.key), level]);
        }
        break;
      case 'attack':
        if (event.toId === playerId) {
          this.showBanners([{ key: 'hud.incoming', values: { lines: event.lines }, kind: 'warning' }]);
        }
        break;
      case 'finish':
        if (event.wellId === playerId) {
          const key = outcomeKey(match, playerId);
          const kind = key === 'hud.win' ? 'good' : key === 'hud.gameOver' ? 'warning' : undefined;
          this.showBanners([{ key, kind }]);
        }
        break;
    }
  }

  private countdownText(): string {
    return this.countdownValue === 0 ? t('hud.go') : String(this.countdownValue);
  }

  private showCountdown(value: number): void {
    this.countdownValue = value;
    this.countdownTime = value === 0 ? COUNTDOWN_GO_SECONDS : 0;
    setText(this.countdown, this.countdownText());
    this.countdown.classList.toggle('go', value === 0);
    this.countdown.classList.remove('hidden');
  }

  private showBanners(banners: Banner[]): void {
    if (banners.length !== 0) {
      this.bannerData = banners;
      this.bannerTime = BANNER_SECONDS;
      this.writeBanner();
    }
  }

  private writeBanner(): void {
    this.banner.classList.toggle('hidden', this.bannerData.length === 0);
    const titles = document.createElement('div');
    titles.className = 'banner-celebrations';
    const details = document.createElement('div');
    details.className = 'banner-details';
    for (const { key, values, kind, celebration } of this.bannerData) {
      const chip = document.createElement('span');
      chip.className = kind ?? '';
      chip.textContent = t(key, values);
      (celebration ? titles : details).appendChild(chip);
    }
    this.banner.replaceChildren(...[titles, details].filter((row) => row.childElementCount > 0));
  }

  private layout(): void {
    if (!this.activeMatch) {
      return;
    }
    const width = this.root.clientWidth;
    const height = this.root.clientHeight;
    if (width === 0 || height === 0) {
      return;
    }
    const layout = layoutForElement(this.root, this.activeMatch.mode === 'battle');
    const scale = height / layout.height;
    const x = (worldX: number) => width / 2 + worldX * scale;
    const y = (worldY: number) => height / 2 + (layout.centerY - worldY) * scale;
    const frameHalfWidth = BOARD.width / 2 + 0.65;
    const left = x(layout.primary.x - frameHalfWidth * layout.primary.scale);
    const right = x(layout.primary.x + frameHalfWidth * layout.primary.scale);
    const top = y(layout.primary.bottom + BOARD.visibleHeight * layout.primary.scale);
    const secondary = layout.secondary;
    const stacked = secondary !== null && secondary.bottom < layout.primary.bottom;
    this.root.classList.toggle('hud-stacked', stacked);
    let nextLeft = right;
    let nextRight = width;
    if (secondary && !stacked) {
      const middleRight = x(secondary.x - frameHalfWidth * secondary.scale);
      const outerLeft = x(secondary.x + frameHalfWidth * secondary.scale);
      if (middleRight - right >= 58 || middleRight - right >= width - outerLeft) {
        nextRight = middleRight;
      } else {
        nextLeft = outerLeft;
      }
    }
    const positions = {
      'well-left': left,
      'well-x': x(layout.primary.x),
      'well-top': top,
      'well-y': y(layout.primary.bottom + BOARD.visibleHeight * layout.primary.scale / 2),
      'next-left': nextLeft,
      'next-width': nextRight - nextLeft,
      'opponent-x': secondary ? x(secondary.x) : 0,
      'opponent-left': secondary ? x(secondary.x - frameHalfWidth * secondary.scale) : 0,
      'opponent-top': secondary ? y(secondary.bottom + (BOARD.visibleHeight + (stacked ? 0 : 3.2)) * secondary.scale) : 0,
    };
    for (const [name, value] of Object.entries(positions)) {
      this.root.style.setProperty(`--${name}`, `${value}px`);
    }
  }
}

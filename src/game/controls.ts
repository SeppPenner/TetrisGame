import { NO_INPUT, type PlayerInput } from '../core/input';
import { type TextKey, t } from '../i18n/i18n';
import { type GamepadSnapshot, type TouchState, KEY_BINDINGS, MOVEMENT_KEYS, inputFrom, pausePressed } from './inputMapping';

type TouchAction = keyof PlayerInput | 'pause';
export type Shortcut = 'pause' | 'mute' | 'restart' | 'enter';

const SHORTCUTS: ReadonlyMap<string, Shortcut> = new Map([
  ['Escape', 'pause'], ['KeyP', 'pause'], ['KeyM', 'mute'], ['KeyR', 'restart'],
  ['Enter', 'enter'], ['NumpadEnter', 'enter'],
]);

const TOUCH_GROUPS: readonly (readonly [string, readonly (readonly [TouchAction, string, TextKey])[]])[] = [
  ['touch-left', [['left', '◀', 'help.move'], ['right', '▶', 'help.move'], ['softDrop', '▼', 'help.softDrop']]],
  ['touch-right', [['rotateCcw', '↶', 'help.rotateCcw'], ['rotateCw', '↷', 'help.rotateCw'], ['hardDrop', '⇊', 'help.hardDrop']]],
  ['touch-extra', [['hold', '', 'touch.hold'], ['pause', '', 'touch.pause']]],
];

const ACTIONS = Object.keys(KEY_BINDINGS) as (keyof PlayerInput)[];

interface Callbacks {
  acceptsInput(): boolean;
  shortcut(action: Shortcut): boolean;
  onGesture(): void;
  onLeave(): void;
  onReturn(): void;
}

function connectedPads(): GamepadSnapshot[] {
  try {
    return Array.from(navigator.getGamepads?.() ?? []).filter((pad): pad is Gamepad => Boolean(pad?.connected));
  } catch {
    // The browser can restrict gamepad access through its permissions policy.
    return [];
  }
}

export class Controls {
  private readonly physicalKeys = new Set<string>();
  private readonly keys = new Set<string>();
  private readonly tapped = new Set<string>();
  private readonly pointers = new Map<number, keyof PlayerInput>();
  private readonly touchTapped = new Set<keyof PlayerInput>();
  private readonly pad: HTMLElement;
  private readonly coarse = window.matchMedia('(pointer: coarse)');
  private pads: GamepadSnapshot[] = [];
  private lastInput = NO_INPUT;
  private pauseHeld = false;
  private showTouch = false;
  private blockHardDrop = false;
  private blockSoftDrop = false;

  constructor(root: HTMLElement, private readonly callbacks: Callbacks) {
    this.pad = this.createTouchPad(root);
    this.setTouchVisible(false);
    this.coarse.addEventListener('change', () => this.setTouchVisible(this.showTouch));

    window.addEventListener('keydown', (event) => this.keydown(event));
    window.addEventListener('keyup', (event) => {
      this.physicalKeys.delete(event.code);
      this.keys.delete(event.code);
      this.updateDropLocks();
    });
    window.addEventListener('pointerup', this.callbacks.onGesture);
    window.addEventListener('blur', () => this.leave());
    window.addEventListener('focus', this.callbacks.onReturn);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.leave();
      } else {
        this.callbacks.onReturn();
      }
    });
  }

  poll(): void {
    this.pads = connectedPads();
    const pause = pausePressed(this.pads);
    if (pause && !this.pauseHeld) {
      this.callbacks.onGesture();
      this.callbacks.shortcut('pause');
    }
    this.pauseHeld = pause;
    this.updateDropLocks();
  }

  /** After a transition a held drop must be released before it may affect the next piece. */
  reset(): void {
    this.tapped.clear();
    this.touchTapped.clear();
    this.pads = connectedPads();
    const held = inputFrom(this.physicalKeys, this.pads, this.touchState());
    this.blockHardDrop = held.hardDrop;
    this.blockSoftDrop = held.softDrop;
  }

  private updateDropLocks(): void {
    if (this.blockHardDrop || this.blockSoftDrop) {
      const held = inputFrom(this.physicalKeys, this.pads, this.touchState());
      this.blockHardDrop &&= held.hardDrop;
      this.blockSoftDrop &&= held.softDrop;
    }
  }

  read(): PlayerInput {
    const keys = this.tapped.size > 0 ? new Set([...this.keys, ...this.tapped]) : this.keys;
    const touch = this.touchState();
    for (const action of this.touchTapped) {
      touch[action] = true;
    }
    const input = inputFrom(keys, this.pads, touch);
    input.hardDrop &&= !this.blockHardDrop;
    input.softDrop &&= !this.blockSoftDrop;
    for (const action of ACTIONS) {
      const codes = KEY_BINDINGS[action];
      const tap = this.touchTapped.has(action) || codes.some((code) => this.tapped.has(code));
      if (tap && input[action] && this.lastInput[action] && action !== 'softDrop') {
        // Two consecutive taps still need one released step between their press edges.
        input[action] = false;
      } else {
        this.touchTapped.delete(action);
        codes.forEach((code) => this.tapped.delete(code));
      }
    }
    this.lastInput = input;
    return input;
  }

  private touchState(): TouchState {
    const touch: TouchState = {};
    for (const action of this.pointers.values()) {
      touch[action] = true;
    }
    return touch;
  }

  localize(): void {
    this.pad.querySelectorAll<HTMLButtonElement>('[data-label]').forEach((button) => {
      const label = t(button.dataset.label as TextKey);
      button.setAttribute('aria-label', label);
      if (button.dataset.key === 'hold' || button.dataset.key === 'pause') {
        button.textContent = label;
      }
    });
  }

  setTouchVisible(visible: boolean): void {
    this.showTouch = visible;
    this.pad.classList.toggle('hidden', !(visible && this.coarse.matches));
  }

  private leave(): void {
    this.physicalKeys.clear();
    this.keys.clear();
    this.pointers.clear();
    this.pad.querySelectorAll('.down').forEach((button) => button.classList.remove('down'));
    this.reset();
    this.callbacks.onLeave();
  }

  private keydown(event: KeyboardEvent): void {
    const { code } = event;
    if (event.isComposing || event.altKey || event.metaKey || (event.ctrlKey && !code.startsWith('Control'))) {
      return;
    }
    this.callbacks.onGesture();
    if (MOVEMENT_KEYS.has(code) && !event.repeat) {
      this.updateDropLocks();
      this.physicalKeys.add(code);
    }
    const target = event.target;
    const nativeControl = target instanceof HTMLElement && (target.isContentEditable || target.matches('button, input, select, textarea, a[href]'));
    if (nativeControl && (code === 'Enter' || code === 'NumpadEnter' || code === 'Space')) {
      return;
    }
    if (MOVEMENT_KEYS.has(code)) {
      if (!event.repeat) {
        this.keys.add(code);
      }
      if (this.callbacks.acceptsInput()) {
        event.preventDefault();
        if (!event.repeat) {
          this.tapped.add(code);
        }
      }
    }
    const shortcut = SHORTCUTS.get(code);
    if (shortcut && !event.repeat && this.callbacks.shortcut(shortcut)) {
      event.preventDefault();
    }
  }

  private createTouchPad(root: HTMLElement): HTMLElement {
    const pad = document.createElement('div');
    pad.className = 'touch hidden';
    for (const [className, buttons] of TOUCH_GROUPS) {
      const group = document.createElement('div');
      group.className = className;
      for (const [action, icon, label] of buttons) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.key = action;
        button.dataset.label = label;
        button.textContent = icon;
        this.bindTouchButton(button, action);
        group.appendChild(button);
      }
      pad.appendChild(group);
    }
    root.appendChild(pad);
    return pad;
  }

  private bindTouchButton(button: HTMLButtonElement, action: TouchAction): void {
    if (action === 'pause') {
      button.addEventListener('click', () => this.callbacks.shortcut('pause'));
      return;
    }
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !this.callbacks.acceptsInput()) {
        return;
      }
      event.preventDefault();
      this.callbacks.onGesture();
      this.updateDropLocks();
      if (button.hasPointerCapture(event.pointerId) === false && event.isTrusted) {
        button.setPointerCapture(event.pointerId);
      }
      this.pointers.set(event.pointerId, action);
      this.touchTapped.add(action);
      button.classList.add('down');
    });
    const release = (event: PointerEvent): void => {
      this.pointers.delete(event.pointerId);
      button.classList.toggle('down', [...this.pointers.values()].includes(action));
      this.updateDropLocks();
    };
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
    button.addEventListener('click', (event) => {
      if (event.detail === 0 && this.callbacks.acceptsInput()) {
        this.touchTapped.add(action);
      }
    });
  }
}

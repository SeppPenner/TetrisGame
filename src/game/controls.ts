import { NO_INPUT, type PlayerInput } from '../core/input';
import { type TextKey, t } from '../i18n/i18n';
import { type GamepadSnapshot, type TouchState, MOVEMENT_KEYS, inputFrom, pausePressed } from './inputMapping';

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

// Well applies hold, rotation and shift in order, then either hard drops or applies gravity.
const STEP_ORDER: Record<keyof PlayerInput, number> = {
  hold: 0, rotateCw: 1, rotateCcw: 1, left: 2, right: 2, hardDrop: 3, softDrop: 3,
};
const ACTIONS = Object.keys(STEP_ORDER) as (keyof PlayerInput)[];
const BROWSER_CTRL_KEYS = new Set(['KeyR', 'KeyT', 'KeyW', 'KeyN', 'KeyL']);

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
  private readonly keys = new Set<string>();
  private readonly pointers = new Map<number, keyof PlayerInput>();
  private readonly pausePointers = new Set<number>();
  private readonly pending: (keyof PlayerInput)[] = [];
  private readonly blocked = new Set<keyof PlayerInput>();
  private readonly pad: HTMLElement;
  private readonly coarse = window.matchMedia('(pointer: coarse)');
  private pads: GamepadSnapshot[] = [];
  private held = NO_INPUT;
  private lastInput = NO_INPUT;
  private pauseHeld = false;
  private showTouch = false;

  constructor(root: HTMLElement, private readonly callbacks: Callbacks) {
    this.pad = this.createTouchPad(root);
    this.setTouchVisible(false);
    this.coarse.addEventListener('change', () => this.setTouchVisible(this.showTouch));

    window.addEventListener('keydown', (event) => this.keydown(event));
    window.addEventListener('keyup', (event) => {
      if (this.keys.delete(event.code)) {
        this.updateHeld();
      }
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
    this.updateHeld();
  }

  /** After a transition, drops, rotations and hold require a fresh press. */
  reset(): void {
    this.pending.length = 0;
    this.blocked.clear();
    this.pausePointers.clear();
    this.pads = connectedPads();
    this.held = this.heldInput();
    for (const action of ACTIONS) {
      if (this.held[action] && action !== 'left' && action !== 'right') {
        this.blocked.add(action);
      }
    }
  }

  private updateHeld(): void {
    const held = this.heldInput();
    const acceptsInput = this.callbacks.acceptsInput();
    for (const action of ACTIONS) {
      if (!held[action]) {
        this.blocked.delete(action);
      } else if (acceptsInput && !this.held[action]) {
        this.pending.push(action);
      }
    }
    this.held = held;
  }

  read(): PlayerInput {
    const input = { ...this.held };
    for (const action of this.blocked) {
      input[action] = false;
    }
    for (const action of this.pending) {
      input[action] = false;
    }

    let order = -1;
    let consumed = 0;
    for (const action of this.pending) {
      const next = STEP_ORDER[action];
      // Stop at the first press that needs a later step or a released step first.
      if (next <= order || (this.lastInput[action] && action !== 'softDrop')) {
        break;
      }
      input[action] = true;
      order = next;
      consumed++;
    }
    this.pending.splice(0, consumed);
    this.lastInput = input;
    return input;
  }

  private heldInput(): PlayerInput {
    const touch: TouchState = {};
    for (const action of this.pointers.values()) {
      touch[action] = true;
    }
    return inputFrom(this.keys, this.pads, touch);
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
    this.keys.clear();
    this.pointers.clear();
    this.pad.querySelectorAll('.down').forEach((button) => button.classList.remove('down'));
    this.reset();
    this.callbacks.onLeave();
  }

  private keydown(event: KeyboardEvent): void {
    const { code } = event;
    const movement = MOVEMENT_KEYS.has(code);
    const acceptsInput = this.callbacks.acceptsInput();
    const target = event.target;
    const textControl = target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));
    const ctrlChord = event.ctrlKey && !code.startsWith('Control');
    const browserShortcut = BROWSER_CTRL_KEYS.has(code) || /^[rtwnl]$/i.test(event.key);
    if (event.isComposing || event.altKey || event.metaKey ||
      (ctrlChord && (!movement || !acceptsInput || textControl || browserShortcut))) {
      return;
    }
    this.callbacks.onGesture();
    if ((code === 'Enter' || code === 'NumpadEnter' || (code === 'Space' && !ctrlChord)) &&
      (textControl || (target instanceof HTMLElement && target.matches('button, a[href]')))) {
      return;
    }
    if (movement) {
      if (!event.repeat) {
        this.keys.add(code);
        this.updateHeld();
      }
      if (acceptsInput) {
        event.preventDefault();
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
      button.addEventListener('pointerdown', (event) => {
        if (event.button === 0) {
          this.pausePointers.add(event.pointerId);
        }
      });
      button.addEventListener('pointerup', (event) => {
        if (this.pausePointers.delete(event.pointerId)) {
          this.callbacks.shortcut('pause');
        }
      });
      const cancel = (event: PointerEvent): void => {
        this.pausePointers.delete(event.pointerId);
      };
      button.addEventListener('pointercancel', cancel);
      button.addEventListener('pointerleave', cancel);
      button.addEventListener('lostpointercapture', cancel);
      button.addEventListener('click', (event) => {
        if (event.detail === 0) {
          this.callbacks.shortcut('pause');
        }
      });
      return;
    }
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !this.callbacks.acceptsInput()) {
        return;
      }
      event.preventDefault();
      this.callbacks.onGesture();
      if (button.hasPointerCapture(event.pointerId) === false && event.isTrusted) {
        button.setPointerCapture(event.pointerId);
      }
      this.pointers.set(event.pointerId, action);
      this.updateHeld();
      button.classList.add('down');
    });
    const release = (event: PointerEvent): void => {
      this.pointers.delete(event.pointerId);
      button.classList.toggle('down', [...this.pointers.values()].includes(action));
      this.updateHeld();
    };
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
    button.addEventListener('click', (event) => {
      if (event.detail === 0 && this.callbacks.acceptsInput() && !this.held[action]) {
        this.pending.push(action);
      }
    });
  }
}

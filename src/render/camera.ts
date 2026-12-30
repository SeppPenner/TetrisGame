import * as THREE from 'three';
import { BOARD } from '../core/constants';

export const WELL_WIDTH = BOARD.width;
export const WELL_HEIGHT = BOARD.visibleHeight;

export interface WellPlacement {
  x: number;
  bottom: number;
  scale: number;
  yaw: number;
}

export interface Layout {
  width: number;
  height: number;
  centerY: number;
  primary: WellPlacement;
  secondary: WellPlacement | null;
}

export type ViewMode = 'menu' | 'match';

const primaryWell: WellPlacement = { x: 0, bottom: 0, scale: 1, yaw: -0.098 };
const SPAWN_HEADROOM = 3;
const SILL_DEPTH = 0.6;
const MOTION_MARGIN = 0.55;

/** CSS reserves the space occupied by the HUD and touch controls in pixels. */
export function layoutForElement(element: HTMLElement, battle: boolean, view: ViewMode = 'match'): Layout {
  const width = Math.max(1, element.clientWidth);
  const height = Math.max(1, element.clientHeight);
  const layout = layoutFor(width / height, battle, view);
  if (view === 'menu') {
    return layout;
  }
  const { paddingTop, paddingBottom } = getComputedStyle(element);
  return fitMatchLayout(layout, parseFloat(paddingTop) / height, parseFloat(paddingBottom) / height);
}

/** Fit the wells inside the usable screen band while keeping the canvas full size. */
export function fitMatchLayout(layout: Layout, topInset: number, bottomInset: number): Layout {
  const wells = layout.secondary ? [layout.primary, layout.secondary] : [layout.primary];
  const top = Math.max(...wells.map((well) => well.bottom + (WELL_HEIGHT + SPAWN_HEADROOM) * well.scale)) + MOTION_MARGIN;
  const bottom = Math.min(...wells.map((well) => well.bottom - SILL_DEPTH * well.scale)) - MOTION_MARGIN;
  const height = Math.max(layout.height, (top - bottom) / Math.max(0.1, 1 - topInset - bottomInset));
  const centerY = THREE.MathUtils.clamp(
    layout.centerY, top - (0.5 - topInset) * height, bottom + (0.5 - bottomInset) * height,
  );
  return { ...layout, height, centerY, width: layout.width * height / layout.height };
}

// The portrait opponent sits below the player's field. Wide views keep the match on one line.
export function layoutFor(aspect: number, battle: boolean, view: ViewMode = 'match'): Layout {
  if (view === 'menu') {
    const height = Math.max(27.5, 15 / aspect);
    const width = height * aspect;
    return {
      width, height, centerY: 10,
      primary: {
        x: aspect >= 1.1 ? width * 0.243 : width * 0.11,
        bottom: aspect >= 1.1 ? 0.6 : 1.9,
        scale: aspect >= 1.1 ? 0.95 : 0.81,
        yaw: -0.19,
      },
      secondary: null,
    };
  }
  if (battle && aspect < 0.98) {
    const height = Math.max(37, 17.8 / aspect);
    const width = height * aspect;
    return {
      width, height, centerY: 7.6,
      primary: { ...primaryWell, x: -0.32, bottom: 0.6 },
      secondary: { x: width * 0.23, bottom: -8.35, scale: 0.35, yaw: 0.12 },
    };
  }
  const wideMargin = THREE.MathUtils.clamp((aspect - 1.75) * 7, 0, 3.1);
  const height = Math.max(27.5 + wideMargin, (battle ? 29.5 : 17.8) / aspect);
  const width = height * aspect;
  return {
    width, height, centerY: aspect >= 0.98 ? 10.9 : 10.1,
    primary: { ...primaryWell, x: battle ? -width * 0.2 : 0 },
    secondary: battle ? { x: width * 0.2, bottom: 1.65, scale: 0.76, yaw: 0.14 } : null,
  };
}

export class CameraRig {
  private impulse = 0;
  private age = 0;

  constructor(readonly camera: THREE.OrthographicCamera) {}

  nudge(amount: number): void {
    this.impulse = Math.min(1, this.impulse + amount);
    this.age = 0;
  }

  reset(): void {
    this.impulse = 0;
    this.age = 0;
  }

  update(layout: Layout, dt: number): void {
    this.age += dt;
    this.impulse *= Math.exp(-13 * dt);
    const x = Math.sin(this.age * 37) * this.impulse * 0.16;
    const y = layout.centerY - Math.cos(this.age * 32) * this.impulse * 0.28;
    const camera = this.camera;
    camera.position.set(x, y, 65);
    camera.left = -layout.width / 2;
    camera.right = layout.width / 2;
    camera.top = layout.height / 2;
    camera.bottom = -layout.height / 2;
    camera.updateProjectionMatrix();
  }
}

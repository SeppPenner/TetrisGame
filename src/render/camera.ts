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

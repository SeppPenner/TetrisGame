import * as THREE from 'three';
import { BOARD, PHYSICS_DT } from '../core/constants';
import { pieceCells } from '../core/pieces';
import { gravityForLevel } from '../core/scoring';
import type { Well } from '../core/well';
import { Blocks } from './blockModel';
import type { WellPlacement } from './camera';
import type { Theme } from './themes';
import { cellX, cellY, disposeTree } from './util';
import { WellView } from './wellView';

const GLOW_COLOURS = {
  clear: new THREE.Color(0x9ffbff),
  level: new THREE.Color(0xffd797),
  danger: new THREE.Color(0xff497a),
  victory: new THREE.Color(0x8bf8bb),
};

export class EntitiesView {
  readonly group = new THREE.Group();
  private readonly frame: WellView;
  private readonly blocks: Blocks;
  private readonly accent: THREE.Color;
  private readonly glow = new THREE.Color();
  private strength = 0;
  private glowColor = GLOW_COLOURS.clear;
  private nudge = 0;

  constructor(readonly well: Well, theme: Theme) {
    this.frame = new WellView(this.group, theme);
    this.blocks = new Blocks(this.group, BOARD.width * BOARD.visibleHeight + 4);
    this.accent = new THREE.Color(theme.frame.accent);
  }

  pulse(colour: keyof typeof GLOW_COLOURS, intensity: number): void {
    if (intensity >= this.strength) {
      this.glowColor = GLOW_COLOURS[colour];
      this.strength = intensity;
    }
  }

  impact(strength: number): void {
    this.nudge = Math.min(this.nudge + strength, 0.27);
  }

  update(placement: WellPlacement, dt: number, alpha: number): void {
    this.group.visible = true;
    this.group.position.set(placement.x, placement.bottom - this.nudge, 0);
    this.group.rotation.y = placement.yaw;
    this.group.scale.setScalar(placement.scale);
    const levelPulse = this.glowColor === GLOW_COLOURS.level;
    this.strength *= Math.exp((levelPulse ? -9 : -3.3) * dt);
    this.nudge *= Math.exp(-17 * dt);

    const well = this.well;
    this.glow.copy(this.accent).lerp(this.glowColor, Math.min(1, this.strength * (levelPulse ? 1.65 : 1)));
    this.frame.update(well.pendingGarbage, this.strength, this.glow);

    this.blocks.clear();
    const clearing = well.clearingRows;
    for (let y = 0; y < BOARD.visibleHeight; y++) {
      const progress = clearing.includes(y) ? well.clearProgress : 0;
      const flash = Math.sin(progress * Math.PI * 0.76) * 0.45;
      const scale = 1 - 0.33 * progress ** 3;
      for (let x = 0; x < BOARD.width; x++) {
        const kind = well.board.get(x, y);
        if (kind) {
          this.blocks.draw(kind, cellX(x), cellY(y), 0.02 + progress * 0.15, scale, flash);
        }
      }
    }
    const active = well.active;
    if (active) {
      const cells = pieceCells(active.type, active.rotation);
      const preciseFall = well.fall - Math.min(well.fall, PHYSICS_DT * gravityForLevel(well.level) * (1 - alpha));
      const ghostY = well.ghostY;
      if (ghostY !== null && active.y !== ghostY && !well.toppedOut) {
        for (const cell of cells) {
          const y = cell.y + ghostY;
          if (y < BOARD.visibleHeight && !cells.some((other) => other.x === cell.x && other.y + active.y === y)) {
            this.blocks.guide(active.type, cellX(cell.x + active.x), cellY(y));
          }
        }
      }
      for (const cell of cells) {
        const y = active.y + cell.y - preciseFall;
        // The active piece may be seen arriving through the open top of the frame.
        if (y < BOARD.visibleHeight + 2 && y >= 0) {
          this.blocks.draw(active.type, cellX(active.x + cell.x), cellY(y), 0.115, 1, 0.06);
        }
      }
    }
    this.blocks.flush();
  }

  dispose(): void {
    this.group.removeFromParent();
    disposeTree(this.group);
  }
}

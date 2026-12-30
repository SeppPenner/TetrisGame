import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { WELL_HEIGHT, WELL_WIDTH } from './camera';
import { glassTexture } from './textures';
import type { Theme } from './themes';
import { box } from './util';

const HALF_WIDTH = WELL_WIDTH / 2;
const METER_HEIGHT = 10.8;

export class WellView {
  private readonly warning: THREE.InstancedMesh;
  private readonly trim: THREE.MeshStandardMaterial;
  private readonly matrix = new THREE.Matrix4();

  constructor(group: THREE.Group, theme: Theme) {
    const { frame } = theme;
    const shell = new THREE.MeshStandardMaterial({
      color: frame.shell, roughness: 0.34, metalness: 0.56, envMapIntensity: 0.72,
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x18263b, roughness: 0.57, metalness: 0.42 });
    const metal = new THREE.MeshStandardMaterial({
      color: frame.metal, roughness: 0.28, metalness: 0.71, envMapIntensity: 0.93,
    });
    this.trim = new THREE.MeshStandardMaterial({
      color: frame.accent, emissive: frame.accent, emissiveIntensity: 0.32,
      roughness: 0.33, metalness: 0.25,
    });

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(WELL_WIDTH, WELL_HEIGHT), new THREE.MeshBasicMaterial({
      map: glassTexture(theme), transparent: true, opacity: 0.986,
    }));
    glass.position.set(0, WELL_HEIGHT / 2, -0.43);
    glass.renderOrder = -1;
    group.add(glass);

    const rail = new RoundedBoxGeometry(0.44, 21.44, 1.34, 2, 0.115);
    const pin = new THREE.CylinderGeometry(0.07, 0.07, 0.06, 8).rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const railX = side * (HALF_WIDTH + 0.22);
      const rib = new THREE.Mesh(rail, shell);
      rib.position.set(railX, 10.12, -0.37);
      group.add(rib);
      box(group, metal, 0.049, 19.8, 0.035, side * 5.29, 10.03, 0.285);
      box(group, this.trim, 0.034, 19.68, 0.056, side * 5.054, 10.01, 0.291);
      for (const height of [0.02, 5, 10, 15, 20.25]) {
        const length = height === 0.02 || height > 20 ? 0.84 : 0.24;
        box(group, metal, 0.51, length, 0.85, railX, height, -0.026);
        box(group, this.trim, 0.18, 0.044, 0.04, railX + side * 0.16, height, 0.419);
        const screw = new THREE.Mesh(pin, dark);
        screw.position.set(railX, height, 0.412);
        group.add(screw);
      }
    }

    const sill = new THREE.Mesh(new RoundedBoxGeometry(10.98, 0.63, 1.63, 2, 0.13), shell);
    sill.position.set(0, -0.28, -0.27);
    group.add(sill);
    box(group, metal, 10.6, 0.052, 0.044, 0, -0.49, 0.535);
    box(group, this.trim, 8.52, 0.046, 0.05, 0, -0.12, 0.547);
    box(group, shell, 10, 0.065, 0.09, 0, 20.025, -0.4);
    for (const side of [-1, 1]) {
      box(group, metal, 2.4, 0.056, 0.22, side * 3.78, 20.07, -0.38);
      for (let tick = 0; tick < 3; tick++) {
        box(group, this.trim, 0.27, 0.059, 0.1, side * (0.25 + tick * 0.47), -0.39, 0.562);
      }
    }

    this.warning = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.16, METER_HEIGHT / 20 - 0.055, 0.19),
      new THREE.MeshBasicMaterial(),
      20,
    );
    this.warning.count = 0;
    this.warning.frustumCulled = false;
    this.warning.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(this.warning);
  }

  update(garbage: number, heat: number, tint: THREE.Color): void {
    this.trim.emissiveIntensity = 0.32 + heat * 1.9;
    this.trim.emissive.copy(tint);
    this.warning.count = Math.min(20, garbage);
    this.warning.visible = this.warning.count > 0;
    for (let i = 0; i < this.warning.count; i++) {
      const y = 0.34 + i * METER_HEIGHT / 20;
      this.warning.setMatrixAt(i, this.matrix.makeTranslation(-5.65, y, -0.1));
      this.warning.setColorAt(i, i < 5 ? amber : red);
    }
    if (this.warning.visible) {
      this.warning.instanceMatrix.needsUpdate = true;
      if (this.warning.instanceColor) {
        this.warning.instanceColor.needsUpdate = true;
      }
    }
  }
}

const amber = new THREE.Color(0xff9a22).multiplyScalar(1.65);
const red = new THREE.Color(0xff3763).multiplyScalar(1.65);

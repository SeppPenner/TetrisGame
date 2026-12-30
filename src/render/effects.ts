import * as THREE from 'three';
import type { MatchEvent } from '../core/events';
import { FACE_COLOR } from './blockModel';
import { WELL_HEIGHT, WELL_WIDTH } from './camera';
import type { EntitiesView } from './entities';
import { Shards } from './particles';
import { cellX, cellY } from './util';

const ICE = new THREE.Color(0xa6f6ff);
const GOLD = new THREE.Color(0xffcc79);
const DANGER = new THREE.Color(0xff6381);
const LIME = new THREE.Color(0x9cffca);

type FlashKind = 0 | 1 | 2 | 3;
const TRAIL = 0;
const STREAK = 1;
const WAVE = 2;
const GLOW = 3;

interface Flash {
  age: number;
  life: number;
  width: number;
  height: number;
  strength: number;
  kind: FlashKind;
  originX: number;
  driftX: number;
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
}

function createFlash(geometry: THREE.PlaneGeometry): Flash {
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTint: { value: new THREE.Color() },
      uStrength: { value: 0 },
      uAge: { value: 0 },
      uKind: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform vec3 uTint;
      uniform float uStrength;
      uniform float uAge;
      uniform int uKind;

      void main() {
        vec2 p = abs(vUv - 0.5) * 2.0;
        float profile;
        if (uKind == 0) {
          float plume = pow(max(0.0, 1.0 - p.x), 3.0) * pow(max(0.0, 1.0 - vUv.y), 1.65);
          float lines = 0.62 + 0.38 * sin(vUv.x * 91.0 + vUv.y * 11.0);
          profile = plume * lines;
        } else if (uKind == 1) {
          float core = exp(-p.y * 16.0) * 0.74 + exp(-p.y * 4.5) * 0.26;
          profile = core * (1.0 - smoothstep(0.65, 1.0, p.x)) * (1.0 - p.y);
        } else if (uKind == 2) {
          float radius = length((vUv - 0.5) * 2.0);
          profile = exp(-abs(radius - 0.82) * 24.0) * (1.0 - smoothstep(0.85, 1.0, radius));
          profile *= 0.75 + 0.25 * sin(atan(vUv.y - 0.5, vUv.x - 0.5) * 12.0 + uAge * 6.0);
        } else {
          profile = pow(max(0.0, 1.0 - length(p)), 2.5);
        }
        gl_FragColor = vec4(uTint, uStrength * profile);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  mesh.visible = false;
  mesh.renderOrder = 4;
  return { mesh, age: 0, life: 0, width: 0, height: 0, strength: 0, kind: TRAIL, originX: 0, driftX: 0 };
}

/** One set per well, in its local coordinates so effects follow the responsive layout. */
export class EffectsView {
  private readonly flashes: Flash[];
  private readonly shards = new Shards(300);
  private next = 0;

  constructor(private readonly view: EntitiesView) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    this.flashes = Array.from({ length: 44 }, () => createFlash(geometry));
    view.group.add(this.shards.mesh, ...this.flashes.map((flash) => flash.mesh));
  }

  private emit(
    kind: FlashKind, x: number, y: number, width: number, height: number,
    tint: THREE.Color, life: number, strength: number, driftX = 0,
  ): THREE.Mesh {
    const flash = this.flashes[this.next]!;
    this.next = (this.next + 1) % this.flashes.length;
    flash.kind = kind;
    flash.age = 0;
    flash.life = life;
    flash.width = width;
    flash.height = height;
    flash.strength = strength;
    flash.originX = x;
    flash.driftX = driftX;
    const { mesh } = flash;
    mesh.visible = true;
    mesh.position.set(x, y, 0.66);
    mesh.material.uniforms.uTint!.value.copy(tint).multiplyScalar(1.96);
    mesh.material.uniforms.uKind!.value = kind;
    return mesh;
  }

  handle(event: MatchEvent): void {
    switch (event.type) {
      case 'hardDrop': {
        const tops = new Map<number, number>();
        const color = FACE_COLOR[event.piece];
        for (const cell of event.cells) {
          if (cell.y < WELL_HEIGHT) {
            tops.set(cell.x, Math.max(cell.y, tops.get(cell.x) ?? 0));
          }
        }
        for (const [x, y] of tops) {
          const length = Math.min(event.distance + 0.32, WELL_HEIGHT + 1.7 - y);
          this.emit(TRAIL, cellX(x), cellY(y) + length / 2 - 0.21, 1.22, length, color, 0.22, 1.08);
        }
        this.view.impact(Math.min(0.21, event.distance * 0.012));
        break;
      }
      case 'lock':
        for (const { x, y } of event.cells) {
          if (y < WELL_HEIGHT) {
            this.shards.emit(cellX(x), cellY(y) - 0.37, FACE_COLOR[event.piece], 0.44, cellX(x) * 0.26);
          }
        }
        break;
      case 'clear': {
        const major = event.info.lines >= 4 || event.info.perfect;
        const tint = event.info.perfect ? GOLD : ICE;
        event.rows.forEach((y, row) => {
          if (y >= WELL_HEIGHT) {
            return;
          }
          this.emit(STREAK, 0, cellY(y), WELL_WIDTH, 0.92, tint, 0.2, 0.9);
          for (let x = 0; x < WELL_WIDTH; x++) {
            const color = FACE_COLOR[event.colors[row]?.[x] ?? 'G'];
            for (let i = 0; i < (major ? 4 : 3); i++) {
              this.shards.emit(cellX(x), cellY(y), i === 0 ? tint : color, major ? 0.83 : 0.72, cellX(x) * 0.88);
            }
          }
        });
        if (major && event.rows.length > 0) {
          const center = event.rows.reduce((sum, y) => sum + cellY(y), 0) / event.rows.length;
          if (event.info.lines === 4) {
            const wave = this.emit(WAVE, 0, center, WELL_WIDTH * 1.8, 10, tint, 0.58, 1.45);
            wave.position.z = -0.2;
          }
          for (const side of [-1, 1]) {
            this.emit(STREAK, side * (WELL_WIDTH / 2 + 1.65), center, 2.2, 1.8, tint, 0.3, 0.98, side * 2.5);
          }
          this.view.impact(0.22);
        }
        this.view.pulse('clear', major ? 0.68 : 0.46);
        break;
      }
      case 'levelUp':
        this.view.pulse('level', 0.9);
        break;
      case 'attack':
        this.view.pulse(event.fromId === this.view.well.id ? 'clear' : 'danger', 0.68);
        break;
      case 'garbage':
        this.view.pulse('danger', 0.86);
        this.emit(STREAK, 0, Math.min(event.lines, WELL_HEIGHT), 11.8, 2.5, DANGER, 0.36, 1.23);
        this.view.impact(0.17);
        break;
      case 'topOut':
        this.view.pulse('danger', 1);
        this.emit(GLOW, 0, 10, 14, 24, DANGER, 0.85, 0.75);
        break;
      case 'finish':
        if (event.won) {
          this.view.pulse('victory', 1);
          this.emit(WAVE, 0, 10, 16, 24, LIME, 0.88, 1);
        }
        break;
    }
  }

  update(dt: number): void {
    this.shards.update(dt);
    for (const flash of this.flashes) {
      if (!flash.mesh.visible) {
        continue;
      }
      flash.age += dt;
      const progress = Math.min(1, flash.age / flash.life);
      const { mesh } = flash;
      if (progress >= 1) {
        mesh.visible = false;
        continue;
      }
      const growth = flash.kind === WAVE ? 0.23 + 0.77 * progress ** 0.7 : 1;
      mesh.position.x = flash.originX + flash.driftX * progress;
      mesh.scale.set(flash.width * growth, flash.height * growth, 1);
      mesh.material.uniforms.uAge!.value = progress;
      mesh.material.uniforms.uStrength!.value = flash.strength * (1 - progress) ** 1.55;
    }
  }
}

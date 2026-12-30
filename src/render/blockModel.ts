import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PIECE_COLORS, type CellKind } from '../core/pieces';
import { blockTexture } from './textures';

const WHITE = new THREE.Color(0xffffff);
const KINDS: readonly CellKind[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L', 'G'];

export const FACE_COLOR = Object.fromEntries(
  KINDS.map((kind) => [kind, new THREE.Color(PIECE_COLORS[kind])]),
) as Record<CellKind, THREE.Color>;

function ghostMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vTint;
      void main() {
        vUv = uv;
        vTint = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vTint;

      void main() {
        vec2 p = abs(vUv - 0.5) - 0.41;
        float d = length(max(p, 0.0)) + min(max(p.x, p.y), 0.0) - 0.074;
        float aa = max(fwidth(d), 0.013);
        float mask = 1.0 - smoothstep(-aa, aa, d);
        float rim = mask * smoothstep(-0.06 - aa, -0.06 + aa, d);
        float seam = pow(1.0 - abs(vUv.x - vUv.y), 18.0);
        vec3 colour = mix(vTint, vec3(0.86, 0.94, 1.0), rim * 0.28);
        gl_FragColor = vec4(colour, mask * (0.13 + seam * 0.07) + rim * 0.53);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function faceMaterial(): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ map: blockTexture() });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute float atlasIndex;\n' + shader.vertexShader.replace(
      '#include <uv_vertex>',
      /* glsl */ `
        #include <uv_vertex>
        vec2 slot = vec2(mod(atlasIndex, 4.0), floor(atlasIndex / 4.0));
        vMapUv = (slot + mix(vec2(0.023), vec2(0.977), vMapUv)) / vec2(4.0, 2.0);
      `,
    );
  };
  return material;
}

/** Two instanced surfaces for all opaque cells, and a separate translucent guide. */
export class Blocks {
  private readonly body: THREE.InstancedMesh;
  private readonly faces: THREE.InstancedMesh;
  private readonly ghosts: THREE.InstancedMesh;
  private readonly atlas: THREE.InstancedBufferAttribute;
  private readonly matrix = new THREE.Matrix4();
  private readonly tint = new THREE.Color();

  constructor(group: THREE.Group, capacity: number) {
    const bodyMaterial = new THREE.MeshPhysicalMaterial({
      roughness: 0.33, metalness: 0.22, clearcoat: 0.58,
      clearcoatRoughness: 0.22, envMapIntensity: 0.7,
    });
    this.body = new THREE.InstancedMesh(new RoundedBoxGeometry(0.94, 0.94, 0.74, 2, 0.107), bodyMaterial, capacity);
    this.faces = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.749, 0.749), faceMaterial(), capacity);
    this.atlas = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    this.faces.geometry.setAttribute('atlasIndex', this.atlas);
    this.ghosts = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.91, 0.91), ghostMaterial(), 4);
    for (const mesh of [this.body, this.faces, this.ghosts]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      group.add(mesh);
    }
    this.ghosts.renderOrder = 2;
  }

  clear(): void {
    this.body.count = 0;
    this.faces.count = 0;
    this.ghosts.count = 0;
  }

  draw(kind: CellKind, x: number, y: number, z: number, scale = 1, flash = 0): void {
    const i = this.body.count++;
    this.faces.count++;
    this.matrix.makeScale(scale, scale, scale).setPosition(x, y, z);
    this.body.setMatrixAt(i, this.matrix);
    this.matrix.setPosition(x, y, z + 0.371 * scale);
    this.faces.setMatrixAt(i, this.matrix);

    this.tint.copy(FACE_COLOR[kind]);
    this.tint.lerp(WHITE, flash);
    this.body.setColorAt(i, this.tint);
    this.faces.setColorAt(i, this.tint);
    this.atlas.setX(i, KINDS.indexOf(kind));
  }

  guide(kind: CellKind, x: number, y: number): void {
    const index = this.ghosts.count++;
    this.ghosts.setMatrixAt(index, this.matrix.makeTranslation(x, y, 0.09));
    this.ghosts.setColorAt(index, FACE_COLOR[kind]);
  }

  flush(): void {
    for (const mesh of [this.body, this.faces, this.ghosts]) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) {
          mesh.instanceColor.needsUpdate = true;
        }
      }
    }
    this.atlas.needsUpdate = true;
  }
}


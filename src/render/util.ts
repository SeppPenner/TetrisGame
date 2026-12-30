import * as THREE from 'three';
import { WELL_WIDTH } from './camera';

export function cellX(x: number): number {
  return x + 0.5 - WELL_WIDTH / 2;
}

export function cellY(y: number): number {
  return y + 0.5;
}

export function box(
  group: THREE.Object3D, material: THREE.Material,
  width: number, height: number, depth: number, x: number, y: number, z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

/** Shared by the procedural sky, moving water and fall shaders. */
export const VALUE_NOISE = /* glsl */ `
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
  }

  float fbm(vec2 p) {
    return noise(p) * 0.57 + noise(p * 2.02 + 3.1) * 0.28 + noise(p * 4.12 - 1.7) * 0.15;
  }
`;

export function disposeTree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    if (object instanceof THREE.InstancedMesh) {
      object.dispose();
    }
    if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Sprite) {
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(material);
      }
    }
  });
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof THREE.Texture) {
        textures.add(value);
      }
    }
    material.dispose();
  }
  for (const texture of textures) {
    texture.dispose();
  }
  for (const geometry of geometries) {
    geometry.dispose();
  }
}


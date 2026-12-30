import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../core/rng';
import type { WorldId } from '../core/worldData';
import { glowTexture } from './textures';
import { VALUE_NOISE, box } from './util';

export interface Reflection {
  x: number;
  width: number;
  color: number;
}

interface Decor {
  group: THREE.Group;
  reflections: readonly Reflection[];
  update(time: number): void;
}

interface BayBox {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  colour: THREE.ColorRepresentation;
}

const TAU = Math.PI * 2;

function batchBoxes(group: THREE.Group, boxes: readonly BayBox[], flat = false): void {
  const geometry = flat ? new THREE.PlaneGeometry() : new THREE.BoxGeometry();
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(), boxes.length);
  const matrix = new THREE.Matrix4();
  const paint = new THREE.Color();
  boxes.forEach(({ x, y, z, w, h, d, colour }, i) => {
    mesh.setMatrixAt(i, matrix.makeScale(w, h, d).setPosition(x, y, z));
    mesh.setColorAt(i, paint.set(colour));
  });
  group.add(mesh);
}

/** Batch stationary architecture while retaining its precomputed face colours. */
function batchArchitecture(group: THREE.Group): void {
  const pieces: THREE.BufferGeometry[] = [];
  const materials = new Set<THREE.MeshBasicMaterial>();
  for (const object of [...group.children]) {
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh || !(object.material instanceof THREE.MeshBasicMaterial)) {
      continue;
    }
    object.updateMatrix();
    const piece = object.geometry.clone().applyMatrix4(object.matrix);
    const color = object.material.color;
    const count = piece.getAttribute('position').count;
    const values = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      color.toArray(values, i * 3);
    }
    piece.setAttribute('color', new THREE.BufferAttribute(values, 3));
    pieces.push(piece);
    materials.add(object.material);
    object.geometry.dispose();
    object.removeFromParent();
  }
  const geometry = mergeGeometries(pieces);
  if (geometry) {
    group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true })));
  }
  pieces.forEach((piece) => piece.dispose());
  materials.forEach((material) => material.dispose());
}

function basinMesh(
  rng: Rng, radius: number, height: number, moss: number, haze: number,
): THREE.Mesh {
  const count = 11;
  const rings: THREE.Vector3[][] = [];
  const positions: number[] = [];
  const colors: number[] = [];
  const granite = new THREE.Color(0x49677d);
  const turf = new THREE.Color(moss);
  const fog = new THREE.Color(0xa6cbd0);
  const shape = Array.from({ length: count }, () => rng.range(0.8, 1.18));
  for (const [row, [y, size]] of [[0.08, 0.52], [0, 0.92], [-0.11, 1], [-0.3, 0.82], [-0.64, 0.52], [-1, 0.083]].entries()) {
    const ring: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const theta = TAU * i / count + (row > 2 ? (row - 2) * 0.13 : 0);
      const r = radius * size * shape[i]!;
      ring.push(new THREE.Vector3(
        Math.cos(theta) * r,
        height * (y + rng.range(-0.027, 0.027)),
        Math.sin(theta) * r * 0.75,
      ));
    }
    rings.push(ring);
  }
  const shade = new THREE.Color();
  function face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.Color, depth: number): void {
    shade.copy(color).multiplyScalar(rng.range(0.61, 1.22) * depth).lerp(fog, haze);
    for (const vertex of [a, b, c]) {
      positions.push(vertex.x, vertex.y, vertex.z);
      colors.push(shade.r, shade.g, shade.b);
    }
  }
  const center = new THREE.Vector3(0, height * 0.11, 0);
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    face(center, rings[0]![j]!, rings[0]![i]!, turf, 1.08);
    for (let r = 0; r < rings.length - 1; r++) {
      const upper = rings[r]!;
      const lower = rings[r + 1]!;
      const material = r < 2 ? turf : granite;
      const brightness = r < 2 ? 1 : 0.78 - (r - 2) * 0.14;
      face(upper[i]!, upper[j]!, lower[i]!, material, brightness);
      face(lower[i]!, upper[j]!, lower[j]!, material, brightness);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }));
}

function grove(group: THREE.Group, rng: Rng, radius: number, height: number, count: number, mist: number): void {
  const trunk = new THREE.CylinderGeometry(0.08, 0.19, 1, 6);
  const bough = new THREE.ConeGeometry(1, 1, 8);
  const material = new THREE.MeshStandardMaterial({ roughness: 0.91 });
  const trunks = new THREE.InstancedMesh(trunk, material, count);
  const crowns = new THREE.InstancedMesh(bough, material, count * 3);
  const matrix = new THREE.Matrix4();
  const shade = new THREE.Color();
  const cloud = new THREE.Color(0xb7d2ce);
  for (let i = 0; i < count; i++) {
    const x = rng.range(-0.65, 0.66) * radius;
    const z = rng.range(-0.42, 0.38) * radius;
    const scale = rng.range(0.64, 1.58) * Math.sqrt(radius / 4.5);
    const y = height * (0.082 - Math.abs(x) / radius * 0.076);
    trunks.setMatrixAt(i, matrix.makeScale(scale, scale * 1.9, scale).setPosition(x, y + scale * 0.9, z));
    trunks.setColorAt(i, shade.set(0x5c5340).lerp(cloud, mist));
    for (let tier = 0; tier < 3; tier++) {
      const width = (0.62 - tier * 0.11) * scale;
      crowns.setMatrixAt(i * 3 + tier, matrix.makeScale(width, scale * 0.97, width).setPosition(x, y + (0.94 + tier * 0.45) * scale, z));
      crowns.setColorAt(i * 3 + tier, shade.set(tier === 2 ? 0x7db466 : 0x347e64).multiplyScalar(rng.range(0.73, 1.2)).lerp(cloud, mist));
    }
  }
  group.add(trunks, crowns);
}

function ruins(island: THREE.Group, radius: number, height: number): void {
  const temple = new THREE.Group();
  temple.position.set(-radius * 0.25, height * 0.092, -radius * 0.31);
  temple.rotation.y = -0.18;
  island.add(temple);
  const stone = new THREE.MeshStandardMaterial({ color: 0xd7b982, roughness: 0.83 });
  const shadow = new THREE.MeshStandardMaterial({ color: 0x9b8064, roughness: 0.93 });
  for (let step = 0; step < 3; step++) {
    box(temple, step === 1 ? shadow : stone, 2.67 - step * 0.35, 0.16, 1.82 - step * 0.27, 0, step * 0.14, 0);
  }
  const pillar = new THREE.CylinderGeometry(0.16, 0.23, 1.7, 7);
  for (const x of [-0.83, 0.83]) {
    const post = new THREE.Mesh(pillar, stone);
    post.position.set(x, 1.16, 0);
    temple.add(post);
    box(temple, shadow, 0.48, 0.14, 0.53, x, 0.42, 0);
    box(temple, stone, 0.5, 0.19, 0.56, x, 2, 0);
  }
  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.83, 0.18, 5, 12, Math.PI), stone);
  arch.position.y = 2.07;
  temple.add(arch);
  box(temple, stone, 0.32, 0.34, 0.52, 0, 2.94, 0);
}

function waterfall(width: number, length: number, phase: number): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  return new THREE.Mesh(new THREE.PlaneGeometry(width, length), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: phase }, uPhase: { value: phase } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime, uPhase;
      ${VALUE_NOISE}

      void main() {
        float y = vUv.y;
        float sway = sin(y * 6.0 + uTime * 1.3) * 0.09 * (1.0 - y);
        float x = abs(vUv.x - 0.5 + sway) * 2.0;
        float flow = fbm(vec2(vUv.x * 17.0, y * 4.0 + uTime * 2.7 + uPhase));
        float strands = smoothstep(0.32, 0.74, flow);
        float silhouette = 1.0 - smoothstep(0.42, 0.97, x + (1.0 - y) * 0.12);
        float fade = smoothstep(0.0, 0.28, y) * (1.0 - smoothstep(0.98, 1.0, y));
        vec3 stream = mix(vec3(0.19, 0.60, 0.76), vec3(0.85, 1.18, 1.25), strands);
        gl_FragColor = vec4(stream, silhouette * fade * (0.31 + strands * 0.61));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
}

function sprite(texture: THREE.Texture, color: number, opacity: number, x: number, y: number, z: number, w: number, h: number): THREE.Sprite {
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, color, opacity, depthWrite: false }));
  glow.position.set(x, y, z);
  glow.scale.set(w, h, 1);
  return glow;
}

function skyIslands(): Decor {
  const rng = new Rng(32025);
  const group = new THREE.Group();
  const vapor = glowTexture();
  const falls: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  const clouds: { mesh: THREE.Sprite; x: number; y: number; speed: number }[] = [];
  const islands = [
    { x: -18.3, y: 9.0, z: -16, radius: 5.85, depth: 8.6, detail: 1, haze: 0.02 },
    { x: 17.4, y: 5.3, z: -15, radius: 6.15, depth: 9.3, detail: 1, haze: 0.03 },
    { x: 8.0, y: 14.4, z: -32, radius: 3.1, depth: 4.8, detail: 1, haze: 0.17 },
    { x: -7.9, y: 16.3, z: -31, radius: 3.45, depth: 5.5, detail: 1, haze: 0.19 },
    { x: -27.2, y: 19.8, z: -35, radius: 5.9, depth: 7.8, detail: 1, haze: 0.17 },
    { x: 28.7, y: 17.5, z: -45, radius: 5.2, depth: 7.8, detail: 1, haze: 0.21 },
    { x: -13.1, y: -3.2, z: -13, radius: 3.95, depth: 4.9, detail: 1, haze: 0.05 },
    { x: 9.5, y: -4.5, z: -12, radius: 3.5, depth: 4.1, detail: 1, haze: 0.05 },
    { x: -14.1, y: 20.6, z: -53, radius: 2.5, depth: 3.8, detail: 0, haze: 0.56 },
    { x: 2.6, y: 24.7, z: -57, radius: 3.2, depth: 4.2, detail: 0, haze: 0.64 },
    { x: 39, y: 8.2, z: -61, radius: 5.3, depth: 7.9, detail: 0, haze: 0.61 },
    { x: -43, y: 4.7, z: -59, radius: 7.0, depth: 9.2, detail: 0, haze: 0.57 },
    { x: -3.4, y: 5.0, z: -83, radius: 3.9, depth: 6.7, detail: 0, haze: 0.74 },
  ];
  for (const [index, island] of islands.entries()) {
    const { x, y, z, radius, depth, detail, haze } = island;
    const shelf = new THREE.Group();
    group.add(shelf);
    shelf.position.set(x, y, z);
    shelf.rotation.set(0.35, rng.range(-0.2, 0.2), rng.range(-0.06, 0.065));
    shelf.add(basinMesh(rng, radius, depth, index % 2 === 0 ? 0x469469 : 0x80a945, haze));
    grove(shelf, rng, radius, depth, detail ? Math.round(radius * 1.7) : 4, haze);
    if (index < 4) {
      ruins(shelf, radius, depth);
      const length = depth * rng.range(1.34, 1.7);
      const outlet = x + radius * (index % 2 === 0 ? 0.26 : -0.29);
      const fall = waterfall(radius * 0.49, length, rng.range(0, 8));
      fall.position.set(outlet, y - length / 2 + depth * 0.02, z + radius * 0.73);
      falls.push(fall);
      group.add(fall);
      for (let i = 0; i < 6; i++) {
        const px = outlet + rng.range(-radius * 0.85, radius * 0.85);
        const py = y - length + rng.range(-0.9, 1.1);
        const mesh = sprite(vapor, 0xe7fbff, 0.54, px, py, z + radius * 0.87, rng.range(3.2, 8), rng.range(1.7, 3.26));
        clouds.push({ mesh, x: px, y: py, speed: rng.range(0.23, 0.57) });
        group.add(mesh);
      }
    }
  }

  return {
    group,
    reflections: [],
    update(time) {
      for (const fall of falls) {
        fall.material.uniforms.uTime!.value = time;
      }
      for (const { mesh, x, y, speed } of clouds) {
        mesh.position.setX(x + Math.sin(time * speed + x) * 1.2);
        mesh.position.setY(y + Math.sin(time * 0.3 + y) * 0.55);
      }
    },
  };
}

function skyline(group: THREE.Group, rng: Rng): void {
  const buildings: BayBox[] = [];
  const lamps: BayBox[] = [];
  const palette = [0x312c5e, 0x272d57, 0x3c315d, 0x282245, 0x303353];
  const colours = [0xe880a1, 0x78cad9, 0xd8b37e, 0x747fd4, 0xa999ec];
  for (let tier = 0; tier < 3; tier++) {
    let x = -66;
    while (x < 66) {
      const w = rng.range(1.0, 3.55);
      const profile = 0.5 + 0.5 * Math.abs(Math.sin(x * 0.17 + tier * 1.8));
      const h = rng.range(2.2, 6.1 + tier * 2.7) * profile;
      const z = -77 + tier * 12 + rng.range(-3, 3);
      const floor = 2.39 + (2 - tier) * 0.93;
      const d = rng.range(0.55, 1.9);
      const colour = new THREE.Color(palette[rng.int(0, palette.length - 1)]!)
        .lerp(new THREE.Color(0x6d6082), (2 - tier) * 0.24);
      const front = z + d / 2;
      buildings.push({ x, y: floor + h / 2, z, w, h, d, colour });
      buildings.push({ x: x + w * 0.32, y: floor + h / 2, z: front + 0.015, w: w * 0.23, h, d: 0.04, colour: colour.clone().multiplyScalar(0.62) });
      buildings.push({ x: x - w * 0.14, y: floor + h + 0.27, z, w: w * 0.64, h: 0.55, d: d * 0.7, colour });
      const light = colours[rng.int(0, colours.length - 1)]!;
      for (let y = floor + 0.4; y < floor + h - 0.25; y += 0.46) {
        for (let wx = -w * 0.4; wx < w * 0.42; wx += 0.32) {
          if (rng.next() < 0.31 + tier * 0.09) {
            lamps.push({ x: x + wx, y, z: front + 0.044, w: rng.range(0.067, 0.17), h: 0.10, d: 0.02, colour: light });
          }
        }
      }
      if (tier === 2 && rng.next() < 0.48) {
        lamps.push({ x, y: floor + h - 0.025, z: front + 0.08, w: w * 0.89, h: 0.075, d: 0.04, colour: light });
      }
      x += w + rng.range(0.16, 1.33);
    }
  }
  batchBoxes(group, buildings);
  batchBoxes(group, lamps, true);
}

function signalTower(group: THREE.Group, x: number, h: number, z: number, color: number): void {
  const body = new THREE.MeshBasicMaterial({ color: 0x22284b });
  const side = new THREE.MeshBasicMaterial({ color: 0x3c3864 });
  const roof = new THREE.MeshBasicMaterial({ color: 0x141d3c });
  const light = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.45) });
  const bottom = 2.42;
  box(group, body, 2.67, h, 1.7, x, bottom + h / 2, z);
  box(group, side, 0.27, h, 0.13, x - 1.12, bottom + h / 2, z + 0.83);
  box(group, light, 0.055, h - 0.3, 0.055, x + 1.29, bottom + h / 2, z + 0.91);
  box(group, light, 0.06, h * 0.63, 0.05, x - 1.21, bottom + h * 0.31, z + 0.92);
  for (let tier = 0; tier < 3; tier++) {
    const w = 3.27 - tier * 0.63;
    const y = bottom + h + tier * 0.74;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.29, w * 0.65, 0.59, 4), roof);
    brim.position.set(x, y + 0.12, z);
    brim.rotation.y = Math.PI / 4;
    group.add(brim);
    box(group, light, w * 0.89, 0.081, 0.16, x, y - 0.1, z + w * 0.46);
    box(group, side, w * 0.61, 0.62, 1.02, x, y + 0.43, z);
  }
  box(group, roof, 0.09, 1.37, 0.09, x, bottom + h + 2.82, z);
  box(group, light, 0.14, 0.15, 0.14, x, bottom + h + 3.56, z);
  const slits: BayBox[] = [];
  for (let floor = 0; floor < h - 0.75; floor += 0.63) {
    for (const lane of [-1, 0, 1]) {
      slits.push({ x: x + lane * 0.54, y: bottom + floor + 0.47, z: z + 0.87, w: 0.22, h: 0.11, d: 0.06, colour: color });
    }
  }
  batchBoxes(group, slits, true);
}

function bridge(group: THREE.Group): void {
  const deck = new THREE.MeshBasicMaterial({ color: 0x141f3e });
  const steel = new THREE.MeshBasicMaterial({ color: 0x33395d });
  const amber = new THREE.MeshBasicMaterial({ color: 0xffaa83 });
  const teal = new THREE.MeshBasicMaterial({ color: 0x629fbb });
  for (const x of [-27, -16.7, -6.4, 3.9, 14.2, 24.5, 34.8]) {
    box(group, deck, 10.36, 0.27, 1.05, x, 3.21, -32);
    box(group, teal, 10.36, 0.051, 0.07, x, 3.35, -31.43);
    box(group, steel, 0.56, 4.42, 0.85, x - 5.15, 3.68, -32);
    box(group, deck, 0.71, 0.17, 1.05, x - 5.15, 5.87, -32);
    const points = [];
    for (let i = 0; i <= 16; i++) {
      const p = i / 16;
      const y = 5.68 - Math.sin(Math.PI * p) * 1.97;
      const wx = x - 5.15 + p * 10.3;
      points.push(new THREE.Vector3(wx, y, -31.43));
      if (i % 2 === 0) {
        box(group, amber, 0.077, 0.09, 0.06, wx, y, -31.37);
        box(group, steel, 0.023, y - 3.36, 0.02, wx, (y + 3.36) / 2, -31.4);
      }
    }
    const cable = new THREE.CatmullRomCurve3(points);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(cable, 19, 0.025, 4), amber));
  }
}

function neonHarbor(): Decor {
  const group = new THREE.Group();
  const rng = new Rng(9716);
  const haze = glowTexture();
  skyline(group, rng);
  const reflections: Reflection[] = [
    { x: -23.6, width: 1.26, color: 0xfeb687 },
    { x: -14.2, width: 0.95, color: 0x59dff5 },
    { x: -7.4, width: 1.18, color: 0xf975eb },
    { x: 0.67, width: 1.65, color: 0xaf83fb },
    { x: 8.1, width: 1.06, color: 0x78cfff },
    { x: 15.6, width: 1.32, color: 0xff8a94 },
    { x: 24.6, width: 0.94, color: 0x7ccaff },
    { x: 32.6, width: 1.17, color: 0xcc84ff },
  ];
  reflections.forEach(({ x, color }, i) => {
    const heights = [8.8, 13.6, 9.1, 6.5, 14.2, 10.4, 7.8, 12.1];
    const y = heights[i]!;
    signalTower(group, x, y, -42 - i % 2 * 4, color);
    group.add(sprite(haze, color, 0.18, x, y + 3.9, -38, 7, 5));
  });
  bridge(group);
  batchArchitecture(group);

  const lanterns: { group: THREE.Group; x: number; y: number; phase: number }[] = [];
  const basket = new THREE.CylinderGeometry(0.23, 0.18, 0.46, 8);
  const paper = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9a52).multiplyScalar(1.68) });
  const cap = new THREE.MeshBasicMaterial({ color: 0x904253 });
  const edge = new THREE.MeshBasicMaterial({ color: 0xffcd88 });
  for (let i = 0; i < 27; i++) {
    const x = i < 10 ? -14 + i * 3.1 + rng.range(-0.6, 0.6) : rng.range(-42, 42);
    const y = rng.range(3.3, 24);
    const z = rng.range(-28, -10);
    const phase = rng.range(0, TAU);
    const lantern = new THREE.Group();
    lantern.position.set(x, y, z);
    lantern.scale.setScalar(rng.range(0.42, 1.07));
    lantern.add(new THREE.Mesh(basket, paper));
    box(lantern, cap, 0.43, 0.075, 0.38, 0, 0.24, 0);
    box(lantern, cap, 0.35, 0.06, 0.32, 0, -0.24, 0);
    box(lantern, edge, 0.11, 0.375, 0.035, -0.043, -0.006, 0.207);
    lantern.add(sprite(haze, 0xff7860, 0.62, 0, 0, 0.3, 2.36, 2.02));
    lanterns.push({ group: lantern, x, y, phase });
    group.add(lantern);
  }

  return {
    group, reflections,
    update(time) {
      for (const lantern of lanterns) {
        const { group, x, y, phase } = lantern;
        group.position.x = x + Math.sin(time * 0.39 + phase) * 0.48;
        group.position.y = y + Math.sin(time * 0.61 + phase) * 0.42;
        group.rotation.z = Math.sin(time * 0.61 + phase + 1.0) * 0.13;
      }
    },
  };
}

export function createDecor(id: WorldId): Decor {
  return id === 'sky-islands' ? skyIslands() : neonHarbor();
}

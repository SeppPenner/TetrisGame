import * as THREE from 'three';
import type { WorldId } from '../core/worldData';
import { createDecor, type Reflection } from './decor';
import type { Theme } from './themes';
import { VALUE_NOISE } from './util';

const PLANE_VERTEX = /* glsl */ `
  varying vec2 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xy;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

function createSky(theme: Theme, night: boolean): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(460, 180), new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uHigh: { value: new THREE.Color(theme.skyHigh) },
      uLow: { value: new THREE.Color(theme.skyLow) },
      uFloor: { value: new THREE.Color(theme.skyFloor) },
      uHaze: { value: new THREE.Color(theme.haze) },
      uSun: { value: new THREE.Color(theme.sun) },
      uSunAt: { value: theme.sunPosition },
      uCloud: { value: new THREE.Color(theme.cloud) },
    },
    vertexShader: PLANE_VERTEX,
    fragmentShader: /* glsl */ `
      varying vec2 vWorld;
      uniform float uTime;
      uniform vec3 uHigh, uLow, uFloor, uHaze, uSun, uCloud;
      uniform vec2 uSunAt;

      ${VALUE_NOISE}

      void main() {
        vec2 p = vWorld;
        vec3 col = mix(uLow, uHigh, smoothstep(0.0, 30.0, p.y));
        col = mix(col, uFloor, 1.0 - smoothstep(-30.0, 4.0, p.y));
        vec2 sun = p - uSunAt;
        float d = length(sun);
        ${night ? /* glsl */ `
          float afterglow = exp(-abs(p.y - 3.2) * 0.095) * exp(-abs(p.x - 12.0) * 0.026);
          col = mix(col, uHaze, afterglow * 0.62);
          vec2 stars = p * 0.66;
          vec2 tile = floor(stars);
          float sparse = step(0.92, hash(tile + 52.3));
          vec2 center = vec2(hash(tile), hash(tile + 13.42)) * 0.72 + 0.14;
          float star = 1.0 - smoothstep(0.019, 0.063, length(fract(stars) - center));
          col += vec3(0.42, 0.62, 1.0) * star * sparse * smoothstep(6.0, 28.0, p.y);
          col += uSun * exp(-d * 0.29) * 0.21;
          float moon = 1.0 - smoothstep(1.38, 1.5, d);
          col += uSun * moon * (0.66 + 0.25 * noise(p * 4.2));
          float wisps = fbm(vec2(p.x * 0.075 + uTime * 0.011, p.y * 0.36 - p.x * 0.028));
          col = mix(col, uCloud, smoothstep(0.58, 0.81, wisps) * 0.38);
        ` : /* glsl */ `
          col = mix(col, uHaze, exp(-abs(p.y - 1.5) * 0.11) * 0.20);
          col += uSun * (exp(-d * 0.20) * 0.34 + exp(-d * 0.10) * 0.095);
          col += uSun * (1.0 - smoothstep(1.57, 1.77, d)) * 1.27;

          vec2 drift = vec2(uTime * 0.024, 0.0);
          vec2 q = vec2(p.x * 0.089, p.y * 0.18 + p.x * 0.023);
          float broad = fbm(q - drift);
          float body = smoothstep(0.49, 0.74, broad);
          float relief = smoothstep(0.43, 0.71, fbm(q - drift - vec2(0.13, 0.17)));
          vec3 cloud = mix(uCloud * vec3(0.64, 0.77, 0.91), uCloud * 1.10,
            clamp(0.61 + (body - relief) * 2.8, 0.0, 1.0));
          col = mix(col, cloud, body * 0.67);

          float bank = fbm(vec2(p.x * 0.055 + uTime * 0.012, p.y * 0.32 - 0.9));
          float mist = clamp((8.8 - p.y + bank * 9.0) * 0.061, 0.0, 1.0);
          col = mix(col, uHaze, mist * smoothstep(0.43, 0.71, bank) * 0.68);
        `}
        col += (hash(gl_FragCoord.xy) - 0.5) * 0.0028;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  mesh.position.set(0, 12, -175);
  mesh.renderOrder = -10;
  return mesh;
}

const WATERLINE = 2.4;

function createWater(reflections: readonly Reflection[]): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const depth = 60;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(360, depth), new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOrigins: { value: reflections.map(({ x, width }) => new THREE.Vector2(x, width)) },
      uLights: { value: reflections.map(({ color }) => new THREE.Color(color)) },
    },
    vertexShader: PLANE_VERTEX,
    fragmentShader: /* glsl */ `
      varying vec2 vWorld;
      uniform float uTime;
      uniform vec2 uOrigins[${reflections.length}];
      uniform vec3 uLights[${reflections.length}];

      ${VALUE_NOISE}

      void main() {
        float depth = ${WATERLINE.toFixed(2)} - vWorld.y;
        vec2 p = vec2(vWorld.x, depth);
        float horizon = exp(-depth * 0.19);
        vec3 water = mix(vec3(0.014, 0.020, 0.064), vec3(0.078, 0.079, 0.147), horizon);
        float rows = fbm(vec2(p.x * 0.16, depth * 2.8 + uTime * 0.61));
        water += vec3(0.065, 0.082, 0.14) * (rows - 0.38) * (0.22 + 0.78 * horizon);
        float chop = sin(depth * 10.1 + rows * 8.0 - uTime * 2.2);
        float ripple = noise(vec2(p.x * 1.15 + uTime * 0.23, depth * 14.5 - uTime * 0.84));
        float glints = smoothstep(0.43, 0.92, ripple * 0.7 + chop * 0.28);
        for (int i = 0; i < ${reflections.length}; i++) {
          float wave = (rows - 0.5) * (0.55 + depth * 0.64) + chop * 0.36;
          float dx = abs(p.x - uOrigins[i].x + wave);
          float width = uOrigins[i].y * (0.7 + depth * 0.11);
          float stripe = exp(-dx / width) * exp(-depth * (0.12 + 0.08 / width));
          water += uLights[i] * stripe * (0.025 + glints * 0.52);
        }
        water += vec3(0.11, 0.17, 0.25) * glints * 0.31;
        gl_FragColor = vec4(water, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  // The angle reveals the water surface while keeping the playfield front-facing.
  mesh.rotation.x = -1.02;
  mesh.position.set(0, WATERLINE - depth * Math.cos(mesh.rotation.x) / 2, -36 - depth * Math.sin(mesh.rotation.x) / 2);
  return mesh;
}

export interface Environment {
  group: THREE.Group;
  update(time: number): void;
}

export function createEnvironment(id: WorldId, theme: Theme): Environment {
  const group = new THREE.Group();
  const sky = createSky(theme, id === 'neon-harbor');
  const decor = createDecor(id);
  group.add(sky, decor.group);
  const water = decor.reflections.length ? createWater(decor.reflections) : null;
  if (water) {
    group.add(water);
  }
  return {
    group,
    update(time) {
      sky.material.uniforms.uTime!.value = time;
      if (water) {
        water.material.uniforms.uTime!.value = time;
      }
      decor.update(time);
    },
  };
}

export function createLights(scene: THREE.Scene): { apply(theme: Theme): void } {
  const ambient = new THREE.HemisphereLight(0xffffff, 0x536179, 1.12);
  const key = new THREE.DirectionalLight(0xffffff, 1.9);
  key.position.set(-11, 25, 16);
  key.target.position.y = 10;
  const rim = new THREE.DirectionalLight(0xffffff, 1.15);
  rim.position.set(15, 17, -8);
  rim.target.position.y = 10;
  scene.add(ambient, key, key.target, rim, rim.target);
  return {
    apply(theme) {
      ambient.color.set(theme.hemisphere);
      ambient.groundColor.set(theme.bounce);
      key.color.set(theme.key);
      rim.color.set(theme.rim);
    },
  };
}

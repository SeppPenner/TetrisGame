import * as THREE from 'three';
import type { WorldId } from '../core/worldData';

interface FrameTheme {
  shell: number;
  metal: number;
  accent: number;
  glassTop: string;
  glassBottom: string;
  etching: string;
}

export interface Theme {
  skyHigh: number;
  skyLow: number;
  skyFloor: number;
  haze: number;
  sun: number;
  sunPosition: THREE.Vector2;
  cloud: number;
  hemisphere: number;
  bounce: number;
  key: number;
  rim: number;
  exposure: number;
  bloom: number;
  frame: FrameTheme;
}

const THEMES: Record<WorldId, Theme> = {
  'sky-islands': {
    skyHigh: 0x1768ac,
    skyLow: 0x57b8d5,
    skyFloor: 0x3f82ae,
    haze: 0xdcf8fb,
    sun: 0xffe6ba,
    sunPosition: new THREE.Vector2(-20, 24),
    cloud: 0xf2fcff,
    hemisphere: 0xe0f3ff,
    bounce: 0x456592,
    key: 0xffeed9,
    rim: 0x75edff,
    exposure: 1.03,
    bloom: 0.13,
    frame: {
      shell: 0x233d50,
      metal: 0xc3ac77,
      accent: 0x8bf8ec,
      glassTop: '#112f45',
      glassBottom: '#071a2a',
      etching: '#6aa0b8',
    },
  },
  'neon-harbor': {
    skyHigh: 0x100d2e,
    skyLow: 0x3a285e,
    skyFloor: 0x181b40,
    haze: 0xaf587d,
    sun: 0xffb7a3,
    sunPosition: new THREE.Vector2(16, 20.6),
    cloud: 0x776b9d,
    hemisphere: 0xd1d9ff,
    bounce: 0x493469,
    key: 0xffe3dc,
    rim: 0x72bcff,
    exposure: 1.12,
    bloom: 0.24,
    frame: {
      shell: 0x352a47,
      metal: 0x9a7a9c,
      accent: 0xc597ff,
      glassTop: '#151831',
      glassBottom: '#090d20',
      etching: '#696aab',
    },
  },
};

export function themeFor(id: WorldId): Theme {
  return THEMES[id];
}


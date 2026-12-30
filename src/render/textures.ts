import * as THREE from 'three';
import { PIECE_TYPES, type CellKind } from '../core/pieces';
import type { Theme } from './themes';

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const context = element.getContext('2d');
  if (!context) {
    throw new Error('2D canvas is unavailable');
  }
  return [element, context];
}

function textureFor(element: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Grid lines are etched into a continuous glass panel, including the heavy five-cell guides. */
export function glassTexture(theme: Theme): THREE.CanvasTexture {
  const [element, context] = canvas(512, 1024);
  const { width, height } = element;
  const base = context.createLinearGradient(0, 0, width * 0.6, height);
  base.addColorStop(0, theme.frame.glassTop);
  base.addColorStop(1, theme.frame.glassBottom);
  context.fillStyle = base;
  context.fillRect(0, 0, width, height);

  const edge = context.createRadialGradient(width * 0.43, height * 0.27, 24, width * 0.47, height * 0.43, 560);
  edge.addColorStop(0, '#9ce7ff19');
  edge.addColorStop(0.7, '#456ad208');
  edge.addColorStop(1, '#00081042');
  context.fillStyle = edge;
  context.fillRect(0, 0, width, height);

  context.strokeStyle = theme.frame.etching;
  context.fillStyle = theme.frame.etching;
  const size = width / 10;
  for (let x = 1; x < 10; x++) {
    context.globalAlpha = x === 5 ? 0.42 : 0.25;
    context.beginPath();
    context.moveTo(x * size, 0);
    context.lineTo(x * size, height);
    context.stroke();
  }
  for (let y = 1; y < 20; y++) {
    context.globalAlpha = y % 5 === 0 ? 0.44 : 0.28;
    context.beginPath();
    context.moveTo(0, y * size);
    context.lineTo(width, y * size);
    context.stroke();
    context.globalAlpha = 0.57;
    for (let x = 1; x < 10; x++) {
      context.fillRect(x * size - 1, y * size - 1, 2, 2);
    }
  }

  context.globalAlpha = 1;
  const reflection = context.createLinearGradient(0, 0, width * 0.57, height * 0.25);
  reflection.addColorStop(0, '#d7f6ff00');
  reflection.addColorStop(0.24, '#d7f6ff08');
  reflection.addColorStop(0.25, '#d7f6ff00');
  reflection.addColorStop(0.35, '#d7f6ff07');
  reflection.addColorStop(0.71, '#d7f6ff00');
  context.fillStyle = reflection;
  context.fillRect(0, 0, width, height);
  return textureFor(element);
}

export const BLOCK_FACE_GLYPHS: Readonly<Record<CellKind, readonly (readonly [number, number])[]>> = {
  I: [[-12, 0], [12, 0]],
  O: [[-8, -8], [8, -8], [8, 8], [-8, 8], [-8, -8]],
  T: [[-11, -6], [11, -6], [0, -6], [0, 10]],
  S: [[-10, 7], [-4, 0], [4, 0], [10, -7]],
  Z: [[-10, -7], [-4, 0], [4, 0], [10, 7]],
  J: [[4, -10], [4, 7], [-6, 7]],
  L: [[-4, -10], [-4, 7], [6, 7]],
  G: [[-8, -8], [8, 8], [0, 0], [8, -8], [-8, 8]],
};

/** One front-face texture per piece kind, packed into an atlas for instancing. */
export function blockTexture(): THREE.CanvasTexture {
  const [element, context] = canvas(512, 256);
  const size = 128;
  ([...PIECE_TYPES, 'G'] as const).forEach((kind, index) => {
    const glyph = BLOCK_FACE_GLYPHS[kind];
    context.save();
    context.translate((index % 4) * size, (1 - Math.floor(index / 4)) * size);

    const ground = context.createLinearGradient(10, 0, 101, 128);
    ground.addColorStop(0, '#f4f4f4');
    ground.addColorStop(0.2, '#dddddd');
    ground.addColorStop(0.62, '#bebebe');
    ground.addColorStop(1, '#a2a2a2');
    context.fillStyle = ground;
    context.fillRect(0, 0, size, size);

    context.lineWidth = 3;
    context.strokeStyle = '#30303036';
    context.beginPath();
    context.roundRect(11, 12, 106, 105, 13);
    context.stroke();
    context.strokeStyle = '#ffffff6a';
    context.beginPath();
    context.moveTo(24, 9);
    context.quadraticCurveTo(10, 9, 10, 25);
    context.lineTo(10, 83);
    context.moveTo(24, 9);
    context.lineTo(99, 9);
    context.stroke();

    const shine = context.createLinearGradient(0, 13, 30, 60);
    shine.addColorStop(0, '#ffffff58');
    shine.addColorStop(1, '#ffffff00');
    context.fillStyle = shine;
    context.beginPath();
    context.moveTo(10, 43);
    context.lineTo(10, 23);
    context.quadraticCurveTo(10, 10, 25, 10);
    context.lineTo(116, 10);
    context.lineTo(116, 25);
    context.quadraticCurveTo(74, 23, 10, 43);
    context.fill();

    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.lineWidth = 5.1;
    for (const [shift, colour] of [[1.8, '#ffffff54'], [0, '#12122293']] as const) {
      context.strokeStyle = colour;
      context.beginPath();
      glyph.forEach(([x, y], i) => {
        if (i === 0) {
          context.moveTo(64 + x, 64 + y + shift);
        } else {
          context.lineTo(64 + x, 64 + y + shift);
        }
      });
      context.stroke();
    }
    context.restore();
  });
  return textureFor(element);
}

/** Soft light that rolls off smoothly into a transparent edge. */
export function glowTexture(): THREE.CanvasTexture {
  const [element, context] = canvas(64, 64);
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, '#fff');
  gradient.addColorStop(0.14, '#ffffffcc');
  gradient.addColorStop(0.46, '#ffffff42');
  gradient.addColorStop(1, '#ffffff00');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return textureFor(element);
}

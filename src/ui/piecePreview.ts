import { PIECE_COLORS, pieceCells, type PieceType } from '../core/pieces';
import { BLOCK_FACE_GLYPHS } from '../render/textures';

let nextPreview = 0;

export function piecePreviewSvg(type: PieceType | null): string {
  if (type === null) {
    return '';
  }
  const id = `preview-${nextPreview++}`;
  const color = PIECE_COLORS[type];
  const cells = pieceCells(type, 0);
  const left = Math.min(...cells.map(({ x }) => x));
  const right = Math.max(...cells.map(({ x }) => x));
  const bottom = Math.min(...cells.map(({ y }) => y));
  const top = Math.max(...cells.map(({ y }) => y));
  const unit = 14;
  const offsetX = (58 - (right - left + 1) * unit) / 2;
  const offsetY = (32 - (top - bottom + 1) * unit) / 2;
  const glyph = BLOCK_FACE_GLYPHS[type].map(([x, y]) => `${7 + x / 5},${7 + y / 5}`).join(' ');
  const blocks = cells.map(({ x, y }) => `
    <g transform="translate(${offsetX + (x - left) * unit} ${offsetY + (top - y) * unit})">
      <rect x=".45" y=".45" width="13.1" height="13.1" rx="2.6" fill="url(#${id}-rim)"/>
      <rect x="1.85" y="1.85" width="10.3" height="10.3" rx="1.65" fill="url(#${id}-face)"/>
      <path d="M3 8V4.5Q3 3 4.5 3H10" fill="none" stroke="#f1fbff" stroke-opacity=".55" stroke-linecap="round" stroke-width=".7"/>
      <polyline points="${glyph}" fill="none" stroke="#071626" stroke-opacity=".54" stroke-width=".85" stroke-linecap="round" stroke-linejoin="round"/>
    </g>`).join('');
  return `<svg class="piece-preview" viewBox="0 0 58 32" role="img" aria-label="${type}" focusable="false">
    <defs>
      <linearGradient id="${id}-rim" x2="65%" y2="100%">
        <stop stop-color="color-mix(in srgb, ${color}, #e8fdff 68%)"/>
        <stop offset=".46" stop-color="color-mix(in srgb, ${color}, #284566 19%)"/>
        <stop offset="1" stop-color="color-mix(in srgb, ${color}, #0b1830 68%)"/>
      </linearGradient>
      <linearGradient id="${id}-face" x2="55%" y2="100%">
        <stop stop-color="color-mix(in srgb, ${color}, #e3f2ff 44%)"/>
        <stop offset=".4" stop-color="color-mix(in srgb, ${color}, #b4cde8 26%)"/>
        <stop offset="1" stop-color="color-mix(in srgb, ${color}, #203854 36%)"/>
      </linearGradient>
    </defs>${blocks}</svg>`;
}

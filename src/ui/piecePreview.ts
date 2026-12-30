import { PIECE_COLORS, PIECE_TYPES, pieceCells, type PieceType } from '../core/pieces';

function draw(type: PieceType): string {
  const cells = pieceCells(type, 0);
  const left = Math.min(...cells.map(({ x }) => x));
  const right = Math.max(...cells.map(({ x }) => x));
  const bottom = Math.min(...cells.map(({ y }) => y));
  const top = Math.max(...cells.map(({ y }) => y));
  const unit = 14;
  const offsetX = (58 - (right - left + 1) * unit) / 2;
  const offsetY = (32 - (top - bottom + 1) * unit) / 2;
  const blocks = cells.map(({ x, y }) => `
    <g transform="translate(${offsetX + (x - left) * unit} ${offsetY + (top - y) * unit})">
      <rect x="0.5" y="0.5" width="13" height="13" rx="2.5" fill="${PIECE_COLORS[type]}"/>
      <path d="M3 9V4l1-1h5" fill="none" stroke="#fff" stroke-opacity=".62" stroke-linecap="round"/>
      <path d="M5 11h5l1-1V5" fill="none" stroke="#08141e" stroke-opacity=".42" stroke-linecap="round"/>
    </g>`).join('');
  return `<svg class="piece-preview" viewBox="0 0 58 32" role="img" aria-label="${type}" focusable="false">${blocks}</svg>`;
}

const previews = new Map(PIECE_TYPES.map((type) => [type, draw(type)]));

export function piecePreviewSvg(type: PieceType | null): string {
  return type === null ? '' : previews.get(type)!;
}

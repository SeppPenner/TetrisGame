import type { Cell, CellKind, PieceType } from './pieces';
import type { ClearInfo, Spin } from './scoring';

/** Events emitted for presentation. Core rules do not consume this queue. */
export type MatchEvent =
  | { type: 'countdown'; value: number }
  | { type: 'spawn'; wellId: number; piece: PieceType }
  | { type: 'move'; wellId: number }
  | { type: 'rotate'; wellId: number; spin: Spin }
  | { type: 'hold'; wellId: number; piece: PieceType }
  | { type: 'softDrop'; wellId: number }
  | { type: 'hardDrop'; wellId: number; piece: PieceType; cells: Cell[]; distance: number }
  | { type: 'lock'; wellId: number; piece: PieceType; cells: Cell[] }
  | { type: 'clear'; wellId: number; rows: number[]; colors: (CellKind | null)[][]; info: ClearInfo; points: number }
  | { type: 'levelUp'; wellId: number; level: number }
  | { type: 'attack'; fromId: number; toId: number; lines: number }
  | { type: 'garbage'; wellId: number; lines: number }
  | { type: 'topOut'; wellId: number }
  | { type: 'finish'; wellId: number; won: boolean; time: number }
  | { type: 'matchOver' };

export type EmitEvent = (event: MatchEvent) => void;

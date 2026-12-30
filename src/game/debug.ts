import type { MatchEvent } from '../core/events';
import type { Match } from '../core/match';
import type { Well } from '../core/well';

export function stackHeight(well: Well | undefined): number {
  if (well) {
    for (let y = well.board.height - 1; y >= 0; y--) {
      if (well.board.rowMask(y) !== 0) {
        return y + 1;
      }
    }
  }
  return 0;
}

export function snapshotWell(well: Well | undefined) {
  if (!well) {
    return null;
  }
  const { score, lines, level, pieces, hold, canHold, next, active, ghostY, pendingGarbage, toppedOut, finished, combo } = well;
  return {
    score, lines, level, pieces, hold, canHold,
    next: [...next],
    active: active ? { ...active } : null,
    ghostY, pendingGarbage, toppedOut, finished, combo,
    stackHeight: stackHeight(well),
  };
}

function mutablePlayer(match: Match): Well | undefined {
  const player = match.player;
  return match.phase === 'finished' || player?.toppedOut ? undefined : player;
}

export function topOut(match: Match): MatchEvent[] {
  const player = mutablePlayer(match);
  if (!player) {
    return [];
  }
  player.active = null;
  player.ghostY = null;
  player.fall = 0;
  player.toppedOut = true;
  // Match.step observes this flag and emits the same finish events as in ordinary play.
  return [{ type: 'topOut', wellId: player.id }];
}

export function fillRows(match: Match, count: number, hole: number): MatchEvent[] {
  const player = mutablePlayer(match);
  if (!player || !Number.isSafeInteger(count) || count <= 0 || !Number.isInteger(hole) || hole < 0 || hole >= player.board.width) {
    return [];
  }
  const { board, active } = player;
  const rows = Math.min(count, board.height);
  if (board.addGarbage(rows, hole)) {
    return topOut(match);
  }
  player.clearingRows = player.clearingRows.map((row) => row + rows);
  if (active) {
    const { type, rotation, x } = active;
    const startY = active.y;
    while (active.y < board.height && !board.fits(type, rotation, x, active.y)) {
      active.y++;
    }
    if (active.y === board.height) {
      return topOut(match);
    }
    if (active.y !== startY) {
      player.fall = 0;
    }
    let ghostY = active.y;
    while (board.fits(type, rotation, x, ghostY - 1)) {
      ghostY--;
    }
    player.ghostY = ghostY;
  }
  return [];
}

export function giveGarbage(match: Match, lines: number): void {
  const player = mutablePlayer(match);
  if (player && Number.isSafeInteger(lines) && lines > 0) {
    player.pendingGarbage += Math.min(lines, Math.max(0, player.board.height - player.pendingGarbage));
  }
}

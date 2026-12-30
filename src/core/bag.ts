import { PIECE_TYPES, type PieceType } from './pieces';
import type { Rng } from './rng';

/** Each consecutive bag is an independently shuffled permutation of all seven pieces. */
export class Bag {
  private remaining: PieceType[] = [];

  constructor(private readonly rng: Rng) {}

  next(): PieceType {
    if (this.remaining.length === 0) {
      this.remaining = [...PIECE_TYPES];
      for (let i = this.remaining.length - 1; i > 0; i--) {
        const j = this.rng.int(0, i);
        [this.remaining[i], this.remaining[j]] = [this.remaining[j]!, this.remaining[i]!];
      }
    }
    return this.remaining.pop()!;
  }
}

export type WorldId = 'sky-islands' | 'neon-harbor';

export interface WorldDefinition {
  id: WorldId;
}

export const WORLDS: readonly WorldDefinition[] = [{ id: 'sky-islands' }, { id: 'neon-harbor' }];

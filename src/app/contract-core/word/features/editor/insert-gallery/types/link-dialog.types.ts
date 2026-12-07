export type LinkTo = 'web' | 'place';

export type Place =
  | { kind: 'heading'; pid: number; level: number; text: string }
  | { kind: 'bookmark'; name: string; text: string };

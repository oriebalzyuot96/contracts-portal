/** What a cross-reference points at: a heading paragraph or a named bookmark. */
export type ReferenceTarget = { kind: 'heading'; pid: number } | { kind: 'bookmark'; name: string };

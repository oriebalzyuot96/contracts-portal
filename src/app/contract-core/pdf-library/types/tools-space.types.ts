import type { BaseSpace } from './tools-base-space.types';

export type Space =
  | { readonly type: BaseSpace }
  | { readonly type: 'indexed'; readonly base: BaseSpace; readonly table: Uint8Array };

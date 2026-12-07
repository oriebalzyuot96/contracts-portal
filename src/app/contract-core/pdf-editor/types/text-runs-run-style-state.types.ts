import { RunStyleKey } from '../enums/run-style-key.enum';
import type { RunStyle } from './text-runs-run-style.types';

/** Each run key's value over a range: shared by every character, or 'mixed'. */
export type RunStyleState = { readonly [K in RunStyleKey]: RunStyle[K] | 'mixed' };

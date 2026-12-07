import type { TextStyle } from '../models/text-edit-text-style.model';

/** Measures text in a given look; the canvas does it in the browser, tests pass a stub. */
export type MeasureRun = (text: string, style: TextStyle) => number;

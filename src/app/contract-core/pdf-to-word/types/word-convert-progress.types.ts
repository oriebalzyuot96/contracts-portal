import type { WordConvertStage } from '../enums/word-convert-stage.enum';

/** Told after each page or picture of a Word conversion: how many of the stage's total are done. */
export type WordConvertProgress = (stage: WordConvertStage, done: number, total: number) => void;

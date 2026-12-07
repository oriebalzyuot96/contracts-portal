import type { ParaAttrs, RunStyle } from './styles.types';

/** Share of the type size read mode's text spacing adds after every letter and space. */
const SPREAD_LETTER = 0.08;
/** How much taller read mode's text spacing makes each line. */
const SPREAD_LINE = 1.35;
/** Scripts whose letters join; spacing them apart would break the words. */
const JOINED = /[؀-ࣿﭐ-﷿ﹰ-﻿]/;

const spreadRuns = new WeakMap<RunStyle, RunStyle>();

/** The run style with read mode's wider letters; joined scripts keep theirs. */
export function spreadRun(style: RunStyle, text: string): RunStyle {
  if (JOINED.test(text)) return style;
  let wide = spreadRuns.get(style);
  if (!wide) {
    const extra = ((style.size * 96) / 72) * SPREAD_LETTER;
    spreadRuns.set(style, (wide = { ...style, letterSpacing: style.letterSpacing + extra }));
  }
  return wide;
}

/** The paragraph attributes with read mode's taller lines. */
export function spreadPara(a: ParaAttrs): ParaAttrs {
  return { ...a, line: Math.round((a.line ?? 240) * SPREAD_LINE) };
}

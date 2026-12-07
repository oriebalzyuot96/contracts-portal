import { Block, Paragraph } from './model';

/** A paragraph's heading level (0 = Heading 1), or null for body text. */
export type HeadingLevel = (p: Paragraph) => number | null;

const levelOf = (b: Block | undefined, level: HeadingLevel): number | null => (b?.type === 'p' ? level(b) : null);

/**
 * The section a top-level heading starts, as [start, end) body indexes: the heading and everything
 * up to the next heading of the same or a higher level. Null when `index` is not a heading.
 */
export function sectionSpan(body: Block[], index: number, level: HeadingLevel): [number, number] | null {
  const own = levelOf(body[index], level);
  if (own === null) return null;
  let end = index + 1;
  while (end < body.length) {
    const l = levelOf(body[end], level);
    if (l !== null && l <= own) break;
    end++;
  }
  return [index, end];
}

/** The body with the section at `index` moved so it starts where `before` stands (body.length for the end). */
export function moveSection(body: Block[], index: number, before: number, level: HeadingLevel): Block[] | null {
  const span = sectionSpan(body, index, level);
  if (!span) return null;
  const [start, end] = span;
  if (before >= start && before <= end) return null;
  const moved = body.slice(start, end);
  const rest = [...body.slice(0, start), ...body.slice(end)];
  const at = before > end ? before - (end - start) : before;
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)];
}

/**
 * Where Alt+Shift+Up or Down moves a section: past the neighbouring section of the same level,
 * never out from under its parent heading. Null at either end.
 */
export function neighbourTarget(body: Block[], index: number, dir: -1 | 1, level: HeadingLevel): number | null {
  const span = sectionSpan(body, index, level);
  if (!span) return null;
  const own = levelOf(body[index], level)!;
  if (dir > 0) {
    const next = levelOf(body[span[1]], level);
    if (next === null || next !== own) return null;
    return sectionSpan(body, span[1], level)![1];
  }
  for (let i = index - 1; i >= 0; i--) {
    const l = levelOf(body[i], level);
    if (l === null) continue;
    if (l < own) return null;
    if (l === own) return i;
  }
  return null;
}

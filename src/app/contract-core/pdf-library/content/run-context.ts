/** What a page's interpretation shares with the forms it draws: caps, warnings, form stack and content bytes. */
import { decodeStream } from '../filters/decode';
import { type Matrix } from '../graphics';
import { IDENTITY } from '../constants/graphics.constants';
import { PdfArray, PdfStream, type PdfObject } from '../objects';
import type { GraphicsState } from '../types/content-interpreter.types';
import { parseContent, type ContentOp } from './lexer';
import { CONTENT_LIMITS } from '../constants/content-4.constants';

export class RunContext {
  operations = 0;
  glyphs = 0;
  readonly formStack = new Set<PdfStream>();
  depth = 0;
  readonly warnings: string[] = [];
  stopped = false;
  /** Some stream had more operators than are read. */
  truncated = false;

  /** With `strict`, an operator that fails throws instead of being skipped with a warning. */
  constructor(readonly strict = false) {}

  warn(message: string): void {
    if (this.warnings.length < 64 && !this.warnings.includes(message)) this.warnings.push(message);
  }
}

export function initialState(ctm: Matrix = IDENTITY): GraphicsState {
  return {
    ctm,
    font: null,
    fontName: '',
    fontSize: 0,
    charSpacing: 0,
    wordSpacing: 0,
    hScale: 1,
    leading: 0,
    rise: 0,
    renderMode: 0,
  };
}

/** The decoded bytes of a page's or form's content (several streams joined with newlines). */
export function contentBytes(
  contents: PdfObject | undefined,
  resolve: (o: PdfObject | undefined) => PdfObject | undefined
): Uint8Array {
  const value = resolve(contents);
  const streams: PdfStream[] = [];
  if (value instanceof PdfStream) streams.push(value);
  else if (value instanceof PdfArray) {
    for (const item of value.asArray()) {
      const stream = resolve(item);
      if (stream instanceof PdfStream) streams.push(stream);
    }
  }
  const parts: Uint8Array[] = [];
  let total = 0;
  for (const stream of streams) {
    const data = decodeStream(stream, CONTENT_LIMITS.maxContentBytes);
    total += data.length + 1;
    if (total > CONTENT_LIMITS.maxContentBytes) break;
    parts.push(data);
  }
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
    out[at++] = 0x0a;
  }
  return out.subarray(0, at);
}

/** The form's matrix as a matrix (identity when missing or broken). */
export function formMatrix(stream: PdfStream): Matrix {
  const values = stream.dict.lookupMaybe('Matrix', PdfArray)?.asNumbers();
  return values && values.length >= 6 && values.slice(0, 6).every(Number.isFinite)
    ? (values.slice(0, 6) as unknown as Matrix)
    : IDENTITY;
}

/** Whether the form may be entered: not already being drawn (a cycle) and not too deep. */
export function canEnterForm(stream: PdfStream, ctx: RunContext): boolean {
  if (ctx.formStack.has(stream)) {
    ctx.warn('Form XObject draws itself (cycle cut)');
    return false;
  }
  if (ctx.depth >= CONTENT_LIMITS.maxFormDepth) {
    ctx.warn(`Form XObjects nested deeper than ${CONTENT_LIMITS.maxFormDepth}`);
    return false;
  }
  return true;
}

const formOps = new WeakMap<PdfStream, { ops: ContentOp[]; truncated: boolean }>();

/** The parsed operations of a form, cached per stream. */
export function parseFormOps(stream: PdfStream, ctx: RunContext): ContentOp[] {
  let parsed = formOps.get(stream);
  if (!parsed) {
    const result = parseContent(decodeStream(stream, CONTENT_LIMITS.maxContentBytes));
    result.warnings.forEach(w => ctx.warn(w));
    parsed = { ops: result.ops, truncated: result.truncated };
    formOps.set(stream, parsed);
  }
  if (parsed.truncated) ctx.truncated = true;
  return parsed.ops;
}

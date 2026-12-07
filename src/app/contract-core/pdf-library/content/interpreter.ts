/**
 * Walks content stream operations with the graphics and text state (CTM, text matrices, font,
 * spacing, scaling, rise) and reports what gets painted: glyphs with their page-space quads,
 * images, paths, marked content and Form XObjects. Forms are entered with cycle protection and
 * depth, operation and glyph caps, so a hostile file ends with a warning instead of a hang.
 */
import { IDENTITY } from '../constants/graphics.constants';
import {
  PdfArray,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfNumber,
  PdfStream,
  PdfString,
  type PdfObject,
} from '../objects';
import { ClipRule } from '../enums/content-clip-rule.enum';
import { ContentEventKind } from '../enums/content-event-kind.enum';
import { MarkedContentEdge } from '../enums/content-marked-content-edge.enum';
import { FontDecoder } from './font';
import { apply, boxQuad, multiply, quadBounds, type Matrix, type Point } from './geometry';
import type { ContentVisitor, GraphicsState, OpenMarkedContent } from '../types/content-interpreter.types';
import type { ContentOp } from './lexer';
import { CONTENT_LIMITS } from '../constants/content-4.constants';
import { placeRun } from './text-run';
import { canEnterForm, formMatrix, parseFormOps, RunContext } from './run-context';

export {
  RunContext,
  initialState,
  contentBytes,
  formMatrix,
  canEnterForm,
  parseFormOps,
} from './run-context';
export type * from '../types/content-interpreter.types';

const n = (object: PdfObject | undefined, fallback = 0) =>
  object instanceof PdfNumber && Number.isFinite(object.value) ? object.value : fallback;
const bytesOf = (object: PdfObject | undefined) =>
  object instanceof PdfString || object instanceof PdfHexString ? object.bytes : null;
const PAINT_OPS = new Set(['S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'n']);

export class ContentInterpreter {
  #state: GraphicsState;
  readonly #stack: GraphicsState[] = [];
  #overflow = 0;
  #tm: Matrix = IDENTITY;
  #tlm: Matrix = IDENTITY;
  #subpaths: Point[][] = [];
  #subpathOps: number[][] = [];
  #current: Point[] | null = null;
  #currentOps: number[] | null = null;
  #pathStart = -1;
  #clip: ClipRule | null = null;
  readonly #marked: OpenMarkedContent[] = [];
  readonly #fontsSeen = new Set<FontDecoder>();
  readonly #corners = new Float64Array(10);

  constructor(
    readonly resources: PdfDict | undefined,
    state: GraphicsState,
    readonly visitor: ContentVisitor,
    readonly ctx: RunContext = new RunContext()
  ) {
    this.#state = { ...state };
  }

  get state(): Readonly<GraphicsState> {
    return this.#state;
  }

  #resource(category: string, name: string): PdfObject | undefined {
    return this.resources?.lookupMaybe(category, PdfDict)?.lookup(name);
  }

  run(ops: readonly ContentOp[]): void {
    for (let i = 0; i < ops.length; i++) {
      if (this.ctx.stopped) return;
      if (++this.ctx.operations > CONTENT_LIMITS.maxOperations) {
        this.ctx.warn(`Stopped after ${CONTENT_LIMITS.maxOperations} operators`);
        this.ctx.stopped = true;
        return;
      }
      try {
        this.#execute(i, ops[i]);
      } catch (error) {
        if (this.ctx.strict || (error as Error).name === 'PdfLimitError') throw error;
        this.ctx.warn(`Operator ${ops[i].op} failed: ${(error as Error).message}`);
      }
    }
  }

  #setFont(font: FontDecoder): void {
    this.#state.font = font;
    if (!this.#fontsSeen.has(font)) {
      this.#fontsSeen.add(font);
      font.warnings.forEach(w => this.ctx.warn(`${font.baseFont || 'Font'}: ${w}`));
    }
  }

  #execute(index: number, operation: ContentOp): void {
    const { op, operands: o } = operation;
    const s = this.#state;
    if (PAINT_OPS.has(op)) return this.#paint(index, op);
    switch (op) {
      case 'q':
        if (this.#stack.length >= CONTENT_LIMITS.maxGraphicsStateDepth) {
          if (++this.#overflow === 1)
            this.ctx.warn(
              `Graphics states nested deeper than ${CONTENT_LIMITS.maxGraphicsStateDepth}`
            );
        } else this.#stack.push({ ...s });
        return;
      case 'Q':
        if (this.#overflow > 0) this.#overflow--;
        else if (this.#stack.length) this.#state = this.#stack.pop()!;
        return;
      case 'cm':
        if (o.length >= 6)
          s.ctm = multiply([n(o[0]), n(o[1]), n(o[2]), n(o[3]), n(o[4]), n(o[5])], s.ctm);
        return;
      case 'gs':
        return this.#extGState(o[0]);
      case 'BT':
        this.#tm = IDENTITY;
        this.#tlm = IDENTITY;
        return;
      case 'Tc':
        s.charSpacing = n(o[0]);
        return;
      case 'Tw':
        s.wordSpacing = n(o[0]);
        return;
      case 'Tz':
        s.hScale = n(o[0], 100) / 100;
        return;
      case 'TL':
        s.leading = n(o[0]);
        return;
      case 'Ts':
        s.rise = n(o[0]);
        return;
      case 'Tr':
        s.renderMode = n(o[0]);
        return;
      case 'Tf': {
        const name = o[0] instanceof PdfName ? o[0].value : '';
        const dict = this.#resource('Font', name);
        if (dict instanceof PdfDict) this.#setFont(FontDecoder.of(dict));
        else {
          this.ctx.warn(`Font ${name} is missing from the resources`);
          this.#setFont(FontDecoder.fallback(this.resources?.resolver ?? { lookup: x => x }));
        }
        s.fontName = name;
        s.fontSize = n(o[1]);
        return;
      }
      case 'Td':
        return this.#moveLine(n(o[0]), n(o[1]));
      case 'TD':
        s.leading = -n(o[1]);
        return this.#moveLine(n(o[0]), n(o[1]));
      case 'Tm':
        if (o.length >= 6) {
          this.#tm = [n(o[0]), n(o[1]), n(o[2]), n(o[3]), n(o[4]), n(o[5])];
          this.#tlm = this.#tm;
        }
        return;
      case 'T*':
        return this.#moveLine(0, -s.leading);
      case 'Tj':
        return this.#showBytes(index, operation, o[0]);
      case "'":
        this.#moveLine(0, -s.leading);
        return this.#showBytes(index, operation, o[0]);
      case '"':
        s.wordSpacing = n(o[0]);
        s.charSpacing = n(o[1]);
        this.#moveLine(0, -s.leading);
        return this.#showBytes(index, operation, o[2]);
      case 'TJ': {
        const array = o[0];
        if (!(array instanceof PdfArray)) return;
        const elements: (Uint8Array | number)[] = [];
        for (const item of array.asArray()) {
          const bytes = bytesOf(item);
          if (bytes) elements.push(bytes);
          else if (item instanceof PdfNumber)
            elements.push(Number.isFinite(item.value) ? item.value : 0);
        }
        return this.#show(index, operation, elements);
      }
      case 'm':
        this.#beginPath(index);
        this.#current = [apply(s.ctm, n(o[0]), n(o[1]))];
        this.#currentOps = [index];
        this.#subpaths.push(this.#current);
        this.#subpathOps.push(this.#currentOps);
        return;
      case 'l':
      case 'c':
      case 'v':
      case 'y':
        this.#beginPath(index);
        if (!this.#current || !this.#currentOps) {
          this.#current = [];
          this.#currentOps = [];
          this.#subpaths.push(this.#current);
          this.#subpathOps.push(this.#currentOps);
        }
        for (let k = 0; k + 1 < o.length; k += 2)
          this.#current.push(apply(s.ctm, n(o[k]), n(o[k + 1])));
        this.#currentOps.push(index);
        return;
      case 'h':
        this.#currentOps?.push(index);
        return;
      case 're': {
        this.#beginPath(index);
        const [x, y, w, h] = [n(o[0]), n(o[1]), n(o[2]), n(o[3])];
        this.#subpaths.push([
          apply(s.ctm, x, y),
          apply(s.ctm, x + w, y),
          apply(s.ctm, x + w, y + h),
          apply(s.ctm, x, y + h),
        ]);
        this.#subpathOps.push([index]);
        this.#current = null;
        this.#currentOps = null;
        return;
      }
      case 'W':
        this.#clip = ClipRule.NonZero;
        return;
      case 'W*':
        this.#clip = ClipRule.EvenOdd;
        return;
      case 'Do':
        if (o[0] instanceof PdfName) this.#xobject(index, o[0].value);
        return;
      case 'BI':
        if (operation.inline) {
          this.visitor.image?.({
            kind: ContentEventKind.Image,
            opIndex: index,
            ctm: s.ctm,
            quad: boxQuad(s.ctm, 0, 0, 1, 1),
            inline: operation.inline,
          });
        }
        return;
      case 'sh':
        this.visitor.shading?.(index, s.ctm);
        return;
      case 'BMC':
      case 'BDC':
        return this.#beginMarked(index, o);
      case 'EMC':
        return this.#endMarked(index);
    }
  }

  #extGState(nameObject: PdfObject | undefined): void {
    const gs =
      nameObject instanceof PdfName ? this.#resource('ExtGState', nameObject.value) : undefined;
    const font = gs instanceof PdfDict ? gs.lookupMaybe('Font', PdfArray) : undefined;
    if (!font) return;
    const dict = font.lookupMaybe(0, PdfDict);
    if (dict) {
      this.#setFont(FontDecoder.of(dict));
      this.#state.fontName = '';
    }
    this.#state.fontSize = n(font.lookup(1), this.#state.fontSize);
  }

  #beginMarked(index: number, o: PdfObject[]): void {
    const tag = o[0] instanceof PdfName ? o[0].value : '';
    let properties: PdfDict | undefined;
    let propertiesName: string | undefined;
    if (o[1] instanceof PdfDict) properties = o[1];
    else if (o[1] instanceof PdfName) {
      propertiesName = o[1].value;
      const resolved = this.#resource('Properties', propertiesName);
      if (resolved instanceof PdfDict) properties = resolved;
    }
    const mcidValue = properties?.lookup('MCID');
    const mcid =
      mcidValue instanceof PdfNumber && Number.isInteger(mcidValue.value)
        ? mcidValue.value
        : undefined;
    if (this.#marked.length < CONTENT_LIMITS.maxGraphicsStateDepth)
      this.#marked.push({ opIndex: index, tag, mcid });
    this.visitor.markedContent?.({
      kind: ContentEventKind.MarkedContent,
      edge: MarkedContentEdge.Begin,
      opIndex: index,
      tag,
      properties,
      propertiesName,
      mcid,
    });
  }

  #endMarked(index: number): void {
    const open = this.#marked.pop();
    this.visitor.markedContent?.({
      kind: ContentEventKind.MarkedContent,
      edge: MarkedContentEdge.End,
      opIndex: index,
      tag: open?.tag ?? '',
      properties: undefined,
      propertiesName: undefined,
      mcid: open?.mcid,
    });
  }

  #beginPath(index: number): void {
    if (this.#pathStart < 0) this.#pathStart = index;
  }

  #paint(index: number, op: string): void {
    const keep = this.#subpaths.map(p => p.length > 0);
    const subpaths = this.#subpaths.filter((_, i) => keep[i]);
    const subpathOps = this.#subpathOps.filter((_, i) => keep[i]);
    this.visitor.path?.({
      kind: ContentEventKind.Path,
      opIndex: index,
      startIndex: this.#pathStart < 0 ? index : this.#pathStart,
      ctm: this.#state.ctm,
      paint: op,
      clip: this.#clip,
      subpaths,
      subpathOps,
      bounds: quadBounds(subpaths.flat()),
    });
    this.#subpaths = [];
    this.#subpathOps = [];
    this.#current = null;
    this.#currentOps = null;
    this.#pathStart = -1;
    this.#clip = null;
  }

  #moveLine(tx: number, ty: number): void {
    this.#tlm = multiply([1, 0, 0, 1, tx, ty], this.#tlm);
    this.#tm = this.#tlm;
  }

  #showBytes(index: number, op: ContentOp, operand: PdfObject | undefined): void {
    const bytes = bytesOf(operand);
    if (bytes) this.#show(index, op, [bytes]);
  }

  #show(index: number, op: ContentOp, elements: (Uint8Array | number)[]): void {
    const s = this.#state;
    if (!s.font) {
      this.ctx.warn('Text shown without a font; read with Helvetica metrics');
      this.#setFont(FontDecoder.fallback(this.resources?.resolver ?? { lookup: x => x }));
    }
    const font = s.font!;
    const tm0 = this.#tm;
    const sink = this.visitor.glyphSink;
    sink?.run(index, s);
    const { glyphs, tm } = placeRun(s, font, tm0, elements, this.ctx, sink, this.#corners);
    this.#tm = tm;
    if (!sink)
      this.visitor.show?.({
        kind: ContentEventKind.Show,
        opIndex: index,
        op,
        state: { ...s },
        glyphs,
        elements,
        tmStart: tm0,
        markedContent: this.#marked.slice(),
      });
  }

  #xobject(index: number, name: string): void {
    const object = this.#resource('XObject', name);
    if (!(object instanceof PdfStream)) {
      if (object === undefined) this.ctx.warn(`XObject ${name} is missing from the resources`);
      return;
    }
    const subtype = object.dict.name('Subtype');
    const s = this.#state;
    if (subtype === 'Image') {
      this.visitor.image?.({
        kind: ContentEventKind.Image,
        opIndex: index,
        ctm: s.ctm,
        quad: boxQuad(s.ctm, 0, 0, 1, 1),
        name,
        stream: object,
      });
      return;
    }
    if (subtype !== 'Form') return;
    const event = {
      kind: ContentEventKind.Form,
      opIndex: index,
      name,
      stream: object,
      ctm: s.ctm,
      state: { ...s },
      markedContent: this.#marked.slice(),
    } as const;
    const enter = this.visitor.form ? this.visitor.form(event) : true;
    if (enter) runForm(object, s, this.resources, this.visitor, this.ctx);
  }
}

export function runForm(
  stream: PdfStream,
  state: GraphicsState,
  parentResources: PdfDict | undefined,
  visitor: ContentVisitor,
  ctx: RunContext
): void {
  if (!canEnterForm(stream, ctx)) return;
  ctx.formStack.add(stream);
  ctx.depth++;
  try {
    const resources = stream.dict.lookupMaybe('Resources', PdfDict) ?? parentResources;
    const inner = new ContentInterpreter(
      resources,
      { ...state, ctm: multiply(formMatrix(stream), state.ctm) },
      visitor,
      ctx
    );
    inner.run(parseFormOps(stream, ctx));
  } finally {
    ctx.depth--;
    ctx.formStack.delete(stream);
  }
}

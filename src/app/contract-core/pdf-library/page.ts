/** One page: its boxes, rotation and resources, and drawing text, images, lines and rectangles on it. */
import type { PdfContext } from './context';
import { PdfLimitError } from './errors';
import { degrees, fillColorOp, matrixOp, multiply, rgb, rotation, scaling, skew, strokeColorOp, translation, type Degrees, type Matrix } from './graphics';
import { IDENTITY } from './constants/graphics.constants';
import { PDF_LIMITS } from './constants/limits.constants';
import {
  formatNumber,
  PdfArray,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfNumber,
  PdfRef,
  type PdfObject,
} from './objects';

import { PdfImage } from './images/pdf-image';
import type {
  DrawImageOptions,
  DrawLineOptions,
  DrawRectangleOptions,
  DrawTextOptions,
  PageHost,
  Rect,
} from './types/page.types';

const INHERITABLE = ['Resources', 'MediaBox', 'CropBox', 'Rotate'] as const;
const LINE_BREAK = /\r\n|\r|\n|\f|\u0085|\u2028|\u2029/;

export class PdfPage {
  #ops: string[] = [];
  /** Resource dictionaries this page made itself, which it may add to without touching others. */
  readonly #owned = new WeakSet<PdfDict>();
  #contentRef: PdfRef | null = null;

  constructor(
    readonly ref: PdfRef,
    readonly node: PdfDict,
    private readonly host: PageHost
  ) {}

  get context(): PdfContext {
    return this.host.context;
  }

  /** An attribute of the page or, when the page lacks it, of the nearest page tree node that has it. */
  getInheritable(key: (typeof INHERITABLE)[number] | string): PdfObject | undefined {
    let node: PdfDict | undefined = this.node;
    for (let depth = 0; node && depth < PDF_LIMITS.maxPageTreeDepth; depth++) {
      const value = node.get(key);
      if (value !== undefined) return value;
      node = node.lookupMaybe('Parent', PdfDict);
    }
    return undefined;
  }

  #box(key: string): Rect | undefined {
    const box = this.context.lookupMaybe(this.getInheritable(key), PdfArray);
    if (!box || box.size() < 4) return undefined;
    const [x1, y1, x2, y2] = box.asNumbers();
    if ([x1, y1, x2, y2].some(v => !Number.isFinite(v))) return undefined;
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      width: Math.abs(x2 - x1),
      height: Math.abs(y2 - y1),
    };
  }

  getMediaBox(): Rect {
    return this.#box('MediaBox') ?? { x: 0, y: 0, width: 612, height: 792 };
  }

  getCropBox(): Rect {
    return this.#box('CropBox') ?? this.getMediaBox();
  }

  getTrimBox(): Rect {
    return this.#box('TrimBox') ?? this.getCropBox();
  }

  getSize(): { width: number; height: number } {
    const { width, height } = this.getMediaBox();
    return { width, height };
  }

  getWidth(): number {
    return this.getMediaBox().width;
  }

  getHeight(): number {
    return this.getMediaBox().height;
  }

  setMediaBox(x: number, y: number, width: number, height: number): void {
    this.node.set('MediaBox', this.context.obj([x, y, x + width, y + height]));
  }

  setCropBox(x: number, y: number, width: number, height: number): void {
    this.node.set('CropBox', this.context.obj([x, y, x + width, y + height]));
  }

  setSize(width: number, height: number): void {
    const { x, y } = this.getMediaBox();
    this.setMediaBox(x, y, width, height);
  }

  getRotation(): Degrees {
    const value = this.context.lookupMaybe(this.getInheritable('Rotate'), PdfNumber);
    return degrees(value?.value ?? 0);
  }

  setRotation(angle: Degrees): void {
    if (angle.angle % 90 !== 0)
      throw new Error(`Page rotation must be a multiple of 90, not ${angle.angle}`);
    this.node.set('Rotate', PdfNumber.of(angle.angle));
  }

  /** The page's resources, references followed; with `create`, the page gets its own dictionary to add to. */
  resources(create = false): PdfDict | undefined {
    const own = this.node.get('Resources');
    const resolved = this.context.lookupMaybe(own ?? this.getInheritable('Resources'), PdfDict);
    if (!create) return resolved;
    if (own !== undefined && !(own instanceof PdfRef) && resolved) return resolved;
    const fresh = new PdfDict(this.context);
    if (resolved) for (const [key, value] of resolved.rawEntries()) fresh.set(key, value);
    this.node.set('Resources', fresh);
    this.#owned.add(fresh);
    return fresh;
  }

  #resourceDict(category: string): PdfDict {
    const resources = this.resources(true)!;
    const existing = resources.get(category);
    const resolved = this.context.lookupMaybe(existing, PdfDict);
    if (resolved && this.#owned.has(resolved)) return resolved;
    const own = new PdfDict(this.context);
    this.#owned.add(own);
    if (resolved) for (const [key, value] of resolved.rawEntries()) own.set(key, value);
    resources.set(category, own);
    return own;
  }

  /** Adds a resource (a font or an image) under a fresh name and returns the name; reuses the name it already has. */
  addResource(category: string, prefix: string, value: PdfRef | PdfDict): PdfName {
    const dict = this.#resourceDict(category);
    if (value instanceof PdfRef) {
      for (const [key, existing] of dict.rawEntries())
        if (existing === value) return PdfName.of(key);
    }
    const key = dict.uniqueKey(prefix);
    dict.set(key, value);
    return key;
  }

  #opacityState(fill?: number, stroke?: number): string | null {
    if (fill === undefined && stroke === undefined) return null;
    const state = this.context.obj({ Type: 'ExtGState', ca: fill, CA: stroke });
    return `${this.addResource('ExtGState', 'GS', state).asString()} gs`;
  }

  /** Content added by the draw calls; written to the page's own stream when the document is saved. */
  #push(ops: (string | null | undefined | false)[]): void {
    if (!this.#contentRef) {
      const [push, pop] = this.host.graphicsStateWrappers();
      const contents = this.node.get('Contents');
      const resolved = this.context.lookup(contents);
      const list = new PdfArray(this.context);
      if (resolved instanceof PdfArray) for (const item of resolved.asArray()) list.push(item);
      else if (contents !== undefined && resolved !== undefined) list.push(contents);
      if (list.size()) {
        list.insert(0, push);
        list.push(pop);
      }
      this.#contentRef = this.context.nextRef();
      list.push(this.#contentRef);
      this.node.set('Contents', list);
    }
    for (const op of ops) if (op) this.#ops.push(op);
    if (this.#ops.length > 50_000_000)
      throw new PdfLimitError('Too many drawing operations on one page');
  }

  /** Writes the drawing done so far into the page's content stream. Called by the document before saving. */
  flushDrawing(): void {
    if (!this.#contentRef) return;
    this.context.assign(this.#contentRef, this.context.flateStream(this.#ops.join('\n') + '\n'));
  }

  drawText(text: string, options: DrawTextOptions = {}): void {
    const font = options.font ?? this.host.defaultFont();
    const size = options.size ?? 24;
    const key = this.addResource('Font', 'F', font.ref);
    const lines = text
      .replace(/\t|\u0085|\u2028|\u2029/g, '    ')
      .replace(/[\b\v]/g, '')
      .split(LINE_BREAK);
    const angle = options.rotate?.angle ?? 0;
    const r = (angle * Math.PI) / 180;
    const xs = Math.tan(((options.xSkew?.angle ?? 0) * Math.PI) / 180);
    const ys = Math.tan(((options.ySkew?.angle ?? 0) * Math.PI) / 180);
    const tm: Matrix = [
      Math.cos(r),
      Math.sin(r) + xs,
      -Math.sin(r) + ys,
      Math.cos(r),
      options.x ?? 0,
      options.y ?? 0,
    ];
    const ops: string[] = [];
    for (const line of lines) {
      ops.push(
        font.showText
          ? font.showText(line, size)
          : `${PdfHexString.fromBytes(font.encodeText(line)).toString()} Tj`,
        'T*'
      );
    }
    this.#push([
      'q',
      this.#opacityState(options.opacity),
      'BT',
      fillColorOp(options.color ?? rgb(0, 0, 0)),
      `${key.asString()} ${formatNumber(size)} Tf`,
      `${formatNumber(options.lineHeight ?? 24)} TL`,
      `${matrixOp(tm).replace(/ cm$/, ' Tm')}`,
      ...ops,
      'ET',
      'Q',
    ]);
  }

  drawImage(image: PdfImage, options: DrawImageOptions = {}): void {
    const key = this.addResource('XObject', 'Im', image.ref);
    const matrix = [
      skew(options.xSkew?.angle ?? 0, options.ySkew?.angle ?? 0),
      scaling(options.width ?? image.width, options.height ?? image.height),
      rotation(options.rotate?.angle ?? 0),
      translation(options.x ?? 0, options.y ?? 0),
    ].reduce(multiply, IDENTITY);
    this.#push([
      'q',
      this.#opacityState(options.opacity),
      matrixOp(matrix),
      `${key.asString()} Do`,
      'Q',
    ]);
  }

  drawLine(options: DrawLineOptions): void {
    const color = 'color' in options ? options.color : rgb(0, 0, 0);
    const { start, end } = options;
    this.#push([
      'q',
      this.#opacityState(undefined, options.opacity),
      color && strokeColorOp(color),
      `${formatNumber(options.thickness ?? 1)} w`,
      `[${(options.dashArray ?? []).map(formatNumber).join(' ')}] ${formatNumber(options.dashPhase ?? 0)} d`,
      options.lineCap !== undefined && `${options.lineCap} J`,
      `${formatNumber(start.x)} ${formatNumber(start.y)} m`,
      `${formatNumber(end.x)} ${formatNumber(end.y)} l`,
      'S',
      'Q',
    ]);
  }

  drawRectangle(options: DrawRectangleOptions = {}): void {
    const color = 'color' in options || 'borderColor' in options ? options.color : rgb(0, 0, 0);
    const border = options.borderColor;
    const borderWidth = options.borderWidth ?? 0;
    const width = options.width ?? 150;
    const height = options.height ?? 100;
    const matrix = [
      skew(options.xSkew?.angle ?? 0, options.ySkew?.angle ?? 0),
      rotation(options.rotate?.angle ?? 0),
      translation(options.x ?? 0, options.y ?? 0),
    ].reduce(multiply, IDENTITY);
    const paint = color && border && borderWidth ? 'B' : color ? 'f' : border ? 'S' : 'n';
    this.#push([
      'q',
      this.#opacityState(options.opacity, options.borderOpacity),
      color && fillColorOp(color),
      border && strokeColorOp(border),
      `${formatNumber(borderWidth)} w`,
      `[${(options.borderDashArray ?? []).map(formatNumber).join(' ')}] ${formatNumber(options.borderDashPhase ?? 0)} d`,
      matrixOp(matrix),
      `0 0 ${formatNumber(width)} ${formatNumber(height)} re`,
      paint,
      'Q',
    ]);
  }

  /**
   * Points the page at new content (after a redaction rewrote it). Drawing done so far is written
   * first; later drawing goes into a fresh stream after the new content.
   */
  replaceContents(contents: PdfRef | PdfArray): void {
    this.flushDrawing();
    this.#contentRef = null;
    this.#ops = [];
    this.node.set('Contents', contents);
  }

  /** Adds an annotation to the page's /Annots (made when missing) and points its /P at the page. */
  addAnnotation(annotation: PdfRef): void {
    const annots = this.node.lookupMaybe('Annots', PdfArray);
    if (annots) annots.push(annotation);
    else this.node.set('Annots', new PdfArray(this.context, [annotation]));
    this.context.lookupMaybe(annotation, PdfDict)?.set('P', this.ref);
  }

  /** The operator that sets fill and stroke opacity (0 to 1) for what follows; made as a graphics state. */
  opacityOperator(fill: number, stroke = fill): string {
    return this.#opacityState(fill, stroke)!;
  }

  /** Appends raw content operators (already valid PDF syntax) to the page. */
  pushOperators(...ops: string[]): void {
    this.#push(ops);
  }
}

export { PdfImage };
export type {
  DrawImageOptions,
  DrawLineOptions,
  DrawRectangleOptions,
  DrawTextOptions,
  PageHost,
  PdfFont,
  Rect,
} from './types/page.types';

/**
 * Rewrites content streams for a redaction: glyphs under the rectangles are cut out of their
 * strings (the rest keep their positions through TJ adjustments), images and paths are handled,
 * Form XObjects are rewritten as copies, XObjects no longer drawn are dropped from the unit's
 * resources, and marked-content property lists (`/ActualText`, `/Alt`, `/E`) are cleaned once the
 * removed text is known. Any failure throws; nothing is changed until the plan is committed.
 */
import type { MarkedEntry, Unit, UnitResult } from '../types/content-redactor.types';
import type { PdfContext } from '../context';
import {
  PdfArray,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfNumber,
  PdfStream,
  PdfString,
  type PdfObject,
  type PdfRef,
} from '../objects';
import type { Rect } from '../page';
import { normalizeGlyphText } from './bidi-order';
import { MarkedContentEdge } from '../enums/content-marked-content-edge.enum';
import { ScrubTarget } from '../enums/content-scrub-target.enum';
import {
  boxQuad,
  invert,
  multiply,
  quadBounds,
  quadIntersectsRect,
  rectContainsRect,
  rectsIntersect,
  pointInRect,
  type Matrix,
} from './geometry';
import { ContentInterpreter } from './interpreter';
import type { GraphicsState, PathEvent, ShowEvent } from '../types/content-interpreter.types';
import { DIRECT, serializeOps, type ContentOp } from './lexer';
import { CONTENT_LIMITS } from '../constants/content-4.constants';
import { redactImage } from './redact-images';
import { cloneDict, plainDict, PdfRedactionError, type RedactionPlan } from './redact-plan';
import type { RedactionReport, RedactOptions } from '../types/content-redact.types';
import { canEnterForm, formMatrix, parseFormOps, RunContext } from './run-context';
import type { TermMatcher } from './scrub';
import type { TextGlyph } from '../types/content-text.types';

export type { Unit, UnitResult } from '../types/content-redactor.types';

const PATH_OPS = new Set(['m', 'l', 'c', 'v', 'y', 'h', 're']);
const TEXT_KEYS = ['ActualText', 'Alt', 'E'];
const num = (v: number) => PdfNumber.of(Number.isFinite(v) ? Number(v.toFixed(6)) : 0);
const op = (name: string, ...operands: PdfObject[]): ContentOp => ({ op: name, operands });

export class Redactor {
  readonly removedGlyphs: TextGlyph[] = [];
  readonly ctx = new RunContext(true);
  readonly units: UnitResult[] = [];
  readonly #pendingForms: {
    ref: PdfRef;
    dict: PdfDict;
    result: UnitResult;
    resources: () => PdfDict | undefined;
  }[] = [];
  readonly #subdicts = new WeakMap<Unit, Map<string, PdfDict>>();
  /** MCIDs of the page whose marked content lost glyphs, and those that lost all of them. */
  readonly touchedMcids = new Set<number>();
  readonly emptiedMcids = new Set<number>();

  constructor(
    readonly context: PdfContext,
    readonly rects: readonly Rect[],
    readonly options: RedactOptions,
    readonly report: RedactionReport,
    readonly plan: RedactionPlan
  ) {}

  #hits(quad: readonly { x: number; y: number }[]): boolean {
    return this.rects.some(r => quadIntersectsRect(quad, r));
  }

  #glyphHit(quad: readonly { x: number; y: number }[]): boolean {
    if (!this.options.textOnly) return this.#hits(quad);
    const centre = {
      x: quad.reduce((sum, p) => sum + p.x, 0) / quad.length,
      y: quad.reduce((sum, p) => sum + p.y, 0) / quad.length,
    };
    return this.rects.some(r => pointInRect(centre, r));
  }

  #touches(bounds: Rect): boolean {
    return this.rects.some(
      r =>
        rectsIntersect(bounds, r, -1e-9) ||
        (bounds.width === 0 && bounds.height === 0 && pointInRect(bounds, r))
    );
  }

  /** The unit's own copy of a resource category (`XObject`, `Properties`), made once. */
  #subdict(unit: Unit, category: string): PdfDict {
    let map = this.#subdicts.get(unit);
    if (!map) this.#subdicts.set(unit, (map = new Map()));
    let dict = map.get(category);
    if (!dict) {
      const resources = unit.ownResources();
      dict = cloneDict(this.context, resources.lookupMaybe(category, PdfDict));
      resources.set(category, dict);
      map.set(category, dict);
    }
    return dict;
  }

  #addXObject(unit: Unit, prefix: string, ref: PdfRef): PdfName {
    const dict = this.#subdict(unit, 'XObject');
    const key = dict.uniqueKey(prefix);
    dict.set(key, ref);
    return key;
  }

  rewriteUnit(ops: readonly ContentOp[], unit: Unit, state: GraphicsState): UnitResult {
    const replace = new Map<number, ContentOp[]>();
    const stack: MarkedEntry[] = [];
    const entries: MarkedEntry[] = [];
    const imageHost = {
      context: this.context,
      rects: this.rects,
      options: this.options,
      report: this.report,
      plan: this.plan,
      colorSpaces: unit.resources?.lookupMaybe('ColorSpace', PdfDict),
      addXObject: (prefix: string, ref: PdfRef) => this.#addXObject(unit, prefix, ref),
    };
    const interpreter = new ContentInterpreter(
      unit.resources,
      state,
      {
        show: event => this.#text(event, replace, stack),
        image: event => {
          if (this.options.textOnly) {
            if (this.#hits(event.quad)) this.report.graphicsUnder++;
            return;
          }
          const replacement = redactImage(imageHost, event);
          if (replacement) replace.set(event.opIndex, replacement);
        },
        path: event => this.#path(event, ops, replace),
        form: event => {
          this.#form(event.opIndex, event.stream, event.state, unit, replace, stack);
          return false;
        },
        markedContent: event => {
          if (event.edge === MarkedContentEdge.End) {
            stack.pop();
            return;
          }
          const entry: MarkedEntry = {
            op: ops[event.opIndex],
            properties: event.properties,
            propertiesName: event.propertiesName,
            mcid: event.mcid,
            total: 0,
            removed: 0,
          };
          entries.push(entry);
          if (stack.length < CONTENT_LIMITS.maxGraphicsStateDepth) stack.push(entry);
        },
      },
      this.ctx
    );
    interpreter.run(ops);
    if (this.ctx.truncated)
      throw new PdfRedactionError(
        'A content stream has more operators than the limit; nothing was redacted'
      );
    if (this.ctx.stopped)
      throw new PdfRedactionError(
        `Content limit reached (${this.ctx.warnings[this.ctx.warnings.length - 1] ?? ''}); nothing was redacted`
      );
    const out: ContentOp[] = [];
    ops.forEach((operation, i) => out.push(...(replace.get(i) ?? [operation])));
    if (replace.size) this.#pruneXObjects(unit, ops, out);
    const result: UnitResult = { unit, ops: out, entries, changed: replace.size > 0 };
    this.units.push(result);
    return result;
  }

  /** Drops XObjects the rewritten stream no longer draws (removed images, forms replaced by copies). */
  #pruneXObjects(unit: Unit, before: readonly ContentOp[], after: readonly ContentOp[]): void {
    const used = (ops: readonly ContentOp[]) =>
      new Set(
        ops
          .filter(o => o.op === 'Do' && o.operands[0] instanceof PdfName)
          .map(o => (o.operands[0] as PdfName).value)
      );
    const still = used(after);
    const gone = [...used(before)].filter(name => !still.has(name));
    if (!gone.length) return;
    const dict = this.#subdict(unit, 'XObject');
    for (const name of gone) dict.delete(name);
  }

  #text(event: ShowEvent, replace: Map<number, ContentOp[]>, stack: readonly MarkedEntry[]): void {
    const { state } = event;
    const font = state.font;
    let removed = event.glyphs.map(g => this.#glyphHit(g.hitQuad ?? g.quad));
    if (font?.approximate && event.glyphs.length && this.options.textOnly) {
      if (removed.some(Boolean)) {
        removed = removed.map(() => true);
        this.report.warnings.push(
          `Text in ${font.baseFont || 'a font'} has approximate positions; the whole operator was removed`
        );
      }
    } else if (font?.approximate && event.glyphs.length) {
      const bounds = quadBounds(event.glyphs.flatMap(g => [...(g.hitQuad ?? g.quad)]));
      const em = event.glyphs[0].size || state.fontSize || 1;
      const generous = {
        x: bounds.x - em,
        y: bounds.y,
        width: bounds.width + em * (event.glyphs.length + 1),
        height: bounds.height,
      };
      if (this.#touches(generous)) {
        removed = removed.map(() => true);
        this.report.warnings.push(
          `Text in ${font.baseFont || 'a font'} has approximate positions; the whole operator was removed`
        );
      }
    }
    for (const entry of stack) {
      entry.total += removed.length;
      entry.removed += removed.filter(Boolean).length;
    }
    if (!removed.some(Boolean)) return;
    const size = state.fontSize;
    if (size === 0)
      this.report.warnings.push('Text at font size 0 removed without keeping its spacing');
    const items: PdfObject[] = [];
    let chunk: number[] = [];
    let shift = 0;
    const flush = () => {
      if (!chunk.length) return;
      if (shift) items.push(num(shift));
      shift = 0;
      items.push(PdfHexString.fromBytes(Uint8Array.from(chunk)));
      chunk = [];
    };
    let glyphIndex = 0;
    event.elements.forEach((element, elementIndex) => {
      if (typeof element === 'number') {
        flush();
        shift += element;
        return;
      }
      for (
        ;
        glyphIndex < event.glyphs.length && event.glyphs[glyphIndex].element === elementIndex;
        glyphIndex++
      ) {
        const glyph = event.glyphs[glyphIndex];
        if (!removed[glyphIndex]) {
          for (let b = glyph.byteOffset; b < glyph.byteOffset + glyph.length; b++)
            chunk.push(element[b]);
          continue;
        }
        flush();
        const spacing = state.charSpacing + (glyph.isSpace ? state.wordSpacing : 0);
        const advance = font?.vertical ? glyph.vAdvance : glyph.width;
        shift += size ? -(advance * 1000 + (spacing * 1000) / size) : 0;
        this.report.glyphsRemoved++;
        if (glyph.unicode || glyph.isSpace) {
          const angle = font?.vertical
            ? -90
            : (Math.atan2(glyph.quad[1].y - glyph.quad[0].y, glyph.quad[1].x - glyph.quad[0].x) *
                180) /
              Math.PI;
          this.removedGlyphs.push({
            text: normalizeGlyphText(glyph.unicode),
            quad: glyph.quad,
            origin: glyph.origin,
            size: glyph.size || 1,
            angle,
            fontName: font?.baseFont ?? '',
            item: event.opIndex,
            isSpace: glyph.isSpace,
          });
        }
      }
    });
    flush();
    if (shift) items.push(num(shift));
    const ops: ContentOp[] = [];
    if (event.op.op === "'") ops.push(op('T*'));
    if (event.op.op === '"')
      ops.push(op('Tw', num(state.wordSpacing)), op('Tc', num(state.charSpacing)), op('T*'));
    ops.push(op('TJ', new PdfArray(DIRECT, items)));
    replace.set(event.opIndex, ops);
  }

  #path(event: PathEvent, ops: readonly ContentOp[], replace: Map<number, ContentOp[]>): void {
    if (event.paint === 'n' || !this.#touches(event.bounds)) return;
    if (this.options.textOnly) {
      if (this.#paintsUnder(event)) this.report.graphicsUnder++;
      return;
    }
    const removed = new Set<number>();
    const partial: number[] = [];
    event.subpaths.forEach((points, i) => {
      const bounds = quadBounds(points);
      if (!this.#touches(bounds)) return;
      if (!event.clip && this.rects.some(r => rectContainsRect(r, bounds))) removed.add(i);
      else partial.push(i);
    });
    if (!removed.size && !partial.length) return;
    for (const i of removed) for (const index of event.subpathOps[i]) replace.set(index, []);
    const kept = event.subpaths.map((_, i) => i).filter(i => !removed.has(i));
    if (!kept.length) {
      replace.set(event.opIndex, []);
      this.report.pathsRemoved++;
      return;
    }
    if (removed.size) this.report.pathsRemoved++;
    if (!partial.length) return;
    const keptOps = kept.flatMap(i => event.subpathOps[i]).sort((a, b) => a - b);
    for (const index of keptOps) replace.set(index, []);
    const inverse = invert(event.ctm);
    if (!inverse) {
      replace.set(event.opIndex, []);
      this.report.pathsRemoved++;
      return;
    }
    const pathOps = keptOps.map(index => ops[index]).filter(o => PATH_OPS.has(o.op));
    const outer = quadBounds(
      event.subpaths.flat().concat(
        this.rects.flatMap(r => [
          { x: r.x, y: r.y },
          { x: r.x + r.width, y: r.y + r.height },
        ])
      )
    );
    const out: ContentOp[] = [op('q'), op('cm', ...inverse.map(num))];
    for (const r of this.rects) {
      out.push(
        op(
          're',
          num(outer.x - 10),
          num(outer.y - 10),
          num(outer.width + 20),
          num(outer.height + 20)
        )
      );
      out.push(op('re', num(r.x), num(r.y), num(r.width), num(r.height)), op('W*'), op('n'));
    }
    out.push(op('cm', ...event.ctm.map(num)), ...pathOps, op(event.paint), op('Q'));
    if (event.clip) out.push(...pathOps, op(event.clip), op('n'));
    replace.set(event.opIndex, out);
    this.report.pathsClipped++;
  }

  /**
   * Whether a path paints inside a rectangle. A stroke-only path paints its outline alone, so a
   * page frame around a rectangle does not count while one of its sides crossing it does.
   */
  #paintsUnder(event: PathEvent): boolean {
    const strokeOnly = event.paint === 'S' || event.paint === 's';
    return event.subpaths.some(points => {
      const bounds = quadBounds(points);
      if (!this.#touches(bounds)) return false;
      if (!strokeOnly) return true;
      return !this.rects.some(r =>
        rectContainsRect(
          {
            x: bounds.x + 1,
            y: bounds.y + 1,
            width: bounds.width - 2,
            height: bounds.height - 2,
          },
          r
        )
      );
    });
  }

  #form(
    index: number,
    stream: PdfStream,
    state: GraphicsState,
    unit: Unit,
    replace: Map<number, ContentOp[]>,
    stack: readonly MarkedEntry[]
  ): void {
    const ctm: Matrix = multiply(formMatrix(stream), state.ctm);
    const bbox = stream.dict.lookupMaybe('BBox', PdfArray)?.asNumbers();
    if (bbox && bbox.length === 4 && bbox.every(Number.isFinite)) {
      const quad = boxQuad(
        ctm,
        Math.min(bbox[0], bbox[2]),
        Math.min(bbox[1], bbox[3]),
        Math.max(bbox[0], bbox[2]),
        Math.max(bbox[1], bbox[3])
      );
      if (!this.#hits(quad)) return;
    }
    if (this.ctx.formStack.has(stream)) {
      replace.set(index, []);
      this.report.warnings.push('A Form XObject draws itself; the recursive call was removed');
      return;
    }
    if (!canEnterForm(stream, this.ctx))
      throw new PdfRedactionError(
        'Form XObjects nested deeper than the limit; nothing was redacted'
      );
    this.ctx.formStack.add(stream);
    this.ctx.depth++;
    let copy: PdfDict | null = null;
    const ownResources = stream.dict.lookupMaybe('Resources', PdfDict);
    const resources = ownResources ?? unit.resources;
    const formUnit: Unit = {
      resources,
      isPage: false,
      ownResources: () => (copy ??= cloneDict(this.context, resources)),
    };
    let result: UnitResult;
    try {
      result = this.rewriteUnit(parseFormOps(stream, this.ctx), formUnit, { ...state, ctm });
    } finally {
      this.ctx.depth--;
      this.ctx.formStack.delete(stream);
    }
    if (!result.changed) return;
    for (const entry of stack) {
      entry.total++;
      entry.removed++;
    }
    const ref = this.plan.reserve();
    this.#pendingForms.push({
      ref,
      dict: plainDict(this.context, stream),
      result,
      resources: () => copy ?? (ownResources ? undefined : resources),
    });
    this.report.formsRewritten++;
    replace.set(index, [op('Do', this.#addXObject(unit, 'RdF', ref))]);
  }

  /** Cleans marked-content property lists of every rewritten stream and stores the form copies. */
  finish(matcher: TermMatcher): void {
    for (const result of this.units) this.#cleanMarkedContent(result, matcher);
    for (const form of this.#pendingForms) {
      const resources = form.resources();
      if (resources) form.dict.set('Resources', resources);
      this.plan.fill(form.ref, PdfStream.plain(form.dict, serializeOps(form.result.ops), true));
    }
  }

  #cleanProperties(properties: PdfDict, emptied: boolean, matcher: TermMatcher): PdfDict | null {
    let clean: PdfDict | null = null;
    for (const key of TEXT_KEYS) {
      const value = properties.lookup(key);
      if (!(value instanceof PdfHexString || value instanceof PdfString)) continue;
      const text = value.decodeText();
      const next = emptied ? null : matcher.scrub(text);
      if (next === text) continue;
      clean ??= cloneDict(this.context, properties);
      if (next) clean.set(key, PdfHexString.fromText(next));
      else clean.delete(key);
    }
    return clean;
  }

  #cleanMarkedContent(result: UnitResult, matcher: TermMatcher): void {
    const index = new Map<ContentOp, number>();
    result.ops.forEach((o, i) => index.set(o, i));
    for (const entry of result.entries) {
      if (result.unit.isPage && entry.mcid !== undefined && entry.removed > 0) {
        this.touchedMcids.add(entry.mcid);
        if (entry.removed === entry.total) this.emptiedMcids.add(entry.mcid);
      }
      if (!entry.properties || entry.op.op !== 'BDC') continue;
      const clean = this.#cleanProperties(
        entry.properties,
        entry.total > 0 && entry.removed === entry.total,
        matcher
      );
      if (!clean) continue;
      this.report.scrubbed[ScrubTarget.MarkedContent]++;
      if (entry.propertiesName) {
        this.#subdict(result.unit, 'Properties').set(entry.propertiesName, clean);
        continue;
      }
      const at = index.get(entry.op);
      if (at === undefined) continue;
      result.ops[at] = { op: 'BDC', operands: [entry.op.operands[0], clean] };
    }
  }
}

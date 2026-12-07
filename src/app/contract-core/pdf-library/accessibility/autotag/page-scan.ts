/**
 * Reads one page for tagging: the operators, the painted runs they form (each text operator,
 * path, image, form and shading), the glyphs of each run in a glyph store, lines in reading
 * order, ruling lines for tables, and the marked content the file already has.
 */
import { isVisualRtlSequence, normalizeGlyphText } from '../../content/bidi-order';
import { ContentEventKind } from '../../enums/content-event-kind.enum';
import { MarkedContentEdge } from '../../enums/content-marked-content-edge.enum';
import { apply, boxQuad, multiply, quadBounds, viewMatrix } from '../../content/geometry';
import { formMatrix } from '../../content/run-context';
import { GlyphStore } from '../../content/glyph-store';
import {
  ContentInterpreter,
  contentBytes,
  initialState,
  RunContext,
} from '../../content/interpreter';
import type { PathEvent } from '../../types/content-interpreter.types';
import { layoutLines } from '../../content/layout';
import { parseContent } from '../../content/lexer';
import type { Matrix } from '../../graphics';
import { PdfArray, type PdfStream } from '../../objects';
import type { PdfPage, Rect } from '../../page';
import { PdfAutoTagError } from './autotag-error';
import type { Atom, PageScan, Rule } from '../../types/accessibility-autotag.types';
import { AtomKind } from '../../enums/accessibility-atom-kind.enum';
import { AutoTagErrorReason } from '../../enums/accessibility-autotag-report.enum';
import type { OpenMark } from '../../models/accessibility-open-mark.model';

const STROKE = /[SsBb]/;
const CURVES = new Set(['c', 'v', 'y']);
const THIN = 2.5;
const MIN_RULE = 5;
const glyphInfo = new Map<string, { text: string; visual: boolean; shaped: boolean }>();

function infoOf(unicode: string): { text: string; visual: boolean; shaped: boolean } {
  let info = glyphInfo.get(unicode);
  if (!info) {
    const text = normalizeGlyphText(unicode);
    const visual = isVisualRtlSequence(unicode);
    info = { text, visual, shaped: visual || text !== unicode };
    if (glyphInfo.size < 65536) glyphInfo.set(unicode, info);
  }
  return info;
}

function grow(bounds: Rect | null, corners: ArrayLike<number>): Rect {
  let minX = bounds ? bounds.x : Infinity;
  let minY = bounds ? bounds.y : Infinity;
  let maxX = bounds ? bounds.x + bounds.width : -Infinity;
  let maxY = bounds ? bounds.y + bounds.height : -Infinity;
  for (let k = 0; k < 8; k += 2) {
    minX = Math.min(minX, corners[k]);
    maxX = Math.max(maxX, corners[k]);
    minY = Math.min(minY, corners[k + 1]);
    maxY = Math.max(maxY, corners[k + 1]);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function segmentRule(a: { x: number; y: number }, b: { x: number; y: number }): Rule | null {
  if (Math.abs(a.y - b.y) < 1 && Math.abs(a.x - b.x) > MIN_RULE)
    return {
      horizontal: true,
      at: (a.y + b.y) / 2,
      from: Math.min(a.x, b.x),
      to: Math.max(a.x, b.x),
    };
  if (Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) > MIN_RULE)
    return {
      horizontal: false,
      at: (a.x + b.x) / 2,
      from: Math.min(a.y, b.y),
      to: Math.max(a.y, b.y),
    };
  return null;
}

/** Thin rectangles and straight stroked segments of a painted path, in view space. */
export function rulesOf(event: PathEvent, view: Matrix, opNames: readonly string[]): Rule[] {
  const rules: Rule[] = [];
  const stroked = STROKE.test(event.paint);
  event.subpaths.forEach((points, s) => {
    const ops = event.subpathOps[s] ?? [];
    const corners = points.map(p => apply(view, p.x, p.y));
    if (ops.length === 1 && opNames[ops[0]] === 're' && corners.length === 4) {
      const box = quadBounds(corners);
      if (box.height <= THIN && box.width > MIN_RULE)
        rules.push({
          horizontal: true,
          at: box.y + box.height / 2,
          from: box.x,
          to: box.x + box.width,
        });
      else if (box.width <= THIN && box.height > MIN_RULE)
        rules.push({
          horizontal: false,
          at: box.x + box.width / 2,
          from: box.y,
          to: box.y + box.height,
        });
      else if (stroked) {
        for (let k = 0; k < 4; k++) {
          const rule = segmentRule(corners[k], corners[(k + 1) % 4]);
          if (rule) rules.push(rule);
        }
      }
      return;
    }
    if (!stroked || ops.some(i => CURVES.has(opNames[i]))) return;
    for (let k = 1; k < corners.length; k++) {
      const rule = segmentRule(corners[k - 1], corners[k]);
      if (rule) rules.push(rule);
    }
  });
  return rules;
}

/** Where a form XObject drawn with this CTM can paint: its /BBox through its /Matrix and the CTM. */
function formBounds(stream: PdfStream, ctm: Matrix): Rect | null {
  const box = stream.dict.lookupMaybe('BBox', PdfArray)?.asNumbers();
  if (!box || box.length < 4 || !box.every(Number.isFinite)) return null;
  return quadBounds(boxQuad(multiply(formMatrix(stream), ctm), box[0], box[1], box[2], box[3]));
}

/** Reads a page; throws {@link PdfAutoTagError} when its content is too large to read whole. */
export function scanPage(page: PdfPage, index: number): PageScan {
  page.flushDrawing();
  const bytes = contentBytes(page.node.get('Contents'), o => page.context.lookup(o));
  const parsed = parseContent(bytes);
  if (parsed.truncated)
    throw new PdfAutoTagError(
      AutoTagErrorReason.ContentTooLarge,
      `Page ${index + 1} has more operators than can be read; nothing was tagged`
    );
  const ops = parsed.ops;
  const opNames = ops.map(o => o.op);
  const box = page.getCropBox();
  const rotation = page.getRotation().angle;
  const view = viewMatrix(box, rotation);
  const rotated = ((Math.round(rotation / 90) % 4) + 4) % 2 === 1;
  const ctx = new RunContext();
  const store = new GlyphStore(bytes.length / 4);
  const shaped: number[] = [];
  const atoms: Atom[] = [];
  const rules: Rule[] = [];
  const dropOps = new Set<number>();
  const marks: OpenMark[] = [];
  let formMarkBase = -1;
  let formMarkedContent = false;
  let current = -1;
  let formAtom = -1;
  let fontName = '';
  let vertical = false;

  const atTop = () => {
    if (ctx.depth === 0 && formMarkBase >= 0) {
      marks.length = Math.min(marks.length, formMarkBase);
      formMarkBase = -1;
    }
    return ctx.depth === 0;
  };
  const inArtifact = () => marks.some(m => m.tag === 'Artifact');
  const add = (atom: Omit<Atom, 'glyphs'>) => atoms.push({ ...atom, glyphs: 0 }) - 1;
  const formBoxes = new Map<number, Rect | null>();

  const interpreter = new ContentInterpreter(
    page.resources(),
    initialState(),
    {
      glyphSink: {
        run: (opIndex, state) => {
          fontName = state.font?.baseFont ?? state.fontName;
          vertical = !!state.font?.vertical;
          if (ctx.depth > 0) {
            current = formAtom;
            return;
          }
          current = add({
            kind: AtomKind.Text,
            start: opIndex,
            end: opIndex,
            bounds: null,
            inArtifact: inArtifact(),
          });
        },
        glyph: (glyph, corners, size, angle) => {
          if ((glyph.unicode === '' && !glyph.isSpace) || current < 0) return;
          const atom = atoms[current];
          if (atom.inArtifact || (ctx.depth > 0 && inArtifact())) return;
          const { text, visual, shaped: isShaped } = infoOf(glyph.unicode);
          store.push(
            text,
            fontName,
            current,
            glyph.isSpace || /^\s+$/.test(glyph.unicode),
            !!glyph.recovered,
            corners,
            size || 1,
            vertical ? -90 : angle,
            visual
          );
          shaped.push(isShaped ? 1 : 0);
          atom.glyphs++;
          atom.bounds = grow(atom.bounds, corners);
        },
      },
      path: event => {
        if (!atTop()) return;
        const clip = event.paint === 'n';
        add({
          kind: clip ? AtomKind.Clip : AtomKind.Path,
          start: event.startIndex,
          end: event.opIndex,
          bounds: event.bounds,
          inArtifact: inArtifact(),
        });
        if (!clip) rules.push(...rulesOf(event, view, opNames));
      },
      image: event => {
        if (!atTop()) {
          if (formAtom >= 0) atoms[formAtom].hasImage = true;
          return;
        }
        add({
          kind: AtomKind.Image,
          start: event.opIndex,
          end: event.opIndex,
          bounds: quadBounds(event.quad),
          inArtifact: inArtifact(),
          image: event.stream,
        });
      },
      shading: opIndex => {
        if (!atTop()) return;
        add({
          kind: AtomKind.Shading,
          start: opIndex,
          end: opIndex,
          bounds: null,
          inArtifact: inArtifact(),
        });
      },
      form: event => {
        if (!atTop()) return true;
        formAtom = add({
          kind: AtomKind.Form,
          start: event.opIndex,
          end: event.opIndex,
          bounds: null,
          inArtifact: inArtifact(),
          formName: event.name,
        });
        formMarkBase = marks.length;
        formBoxes.set(formAtom, formBounds(event.stream, event.ctm));
        return true;
      },
      markedContent: event => {
        if (event.kind !== ContentEventKind.MarkedContent) return;
        if (ctx.depth > 0) {
          if (event.edge === MarkedContentEdge.Begin) {
            marks.push({ tag: event.tag, opIndex: -1, mcid: event.mcid });
            if (event.mcid !== undefined) formMarkedContent = true;
          } else if (marks.length > formMarkBase) marks.pop();
          return;
        }
        atTop();
        if (event.edge === MarkedContentEdge.Begin) {
          marks.push({ tag: event.tag, opIndex: event.opIndex, mcid: event.mcid });
          return;
        }
        const open = marks.pop();
        if (open && open.mcid !== undefined && open.opIndex >= 0) {
          dropOps.add(open.opIndex);
          dropOps.add(event.opIndex);
        }
      },
    },
    ctx
  );
  interpreter.run(ops);
  formBoxes.forEach((box, index) => {
    if (!atoms[index].glyphs) atoms[index].bounds = box;
  });
  return {
    index,
    page,
    ops,
    atoms,
    store,
    shaped: Uint8Array.from(shaped),
    lines: layoutLines(store, view),
    view,
    width: rotated ? box.height : box.width,
    height: rotated ? box.width : box.height,
    dropOps,
    formMarkedContent,
    rules,
  };
}

/** A user-space rectangle on the displayed page (top-left origin). */
export function toView(scan: PageScan, rect: Rect): Rect {
  const { x, y, width, height } = rect;
  return quadBounds([
    apply(scan.view, x, y),
    apply(scan.view, x + width, y),
    apply(scan.view, x + width, y + height),
    apply(scan.view, x, y + height),
  ]);
}

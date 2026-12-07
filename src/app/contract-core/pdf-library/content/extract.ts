/** Glyphs and text items of a page, read through the interpreter into a {@link GlyphStore}. */
import type { PdfPage } from '../page';
import {
  isVisualRtlSequence,
  logicalUnitText,
  normalizeGlyphText,
  visualToLogical,
} from './bidi-order';
import { layoutBlocks } from './blocks';
import { TextDirection } from '../enums/content-text-direction.enum';
import { viewMatrix } from './geometry';
import { GlyphStore } from './glyph-store';
import { STRIDE } from '../constants/content-2.constants';
import { ContentInterpreter, contentBytes, initialState, RunContext } from './interpreter';
import { layoutLines } from './layout';
import { parseContent } from './lexer';
import type { ExtractOptions, PageText, TextBlock, TextGlyph, TextItem } from '../types/content-text.types';

const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;

/** Normalized text and whether it is white space, per distinct glyph text. */
const glyphTexts = new Map<string, { text: string; space: boolean; visual: boolean }>();

function glyphText(unicode: string): { text: string; space: boolean; visual: boolean } {
  let entry = glyphTexts.get(unicode);
  if (!entry) {
    entry = {
      text: normalizeGlyphText(unicode),
      space: /^\s+$/.test(unicode),
      visual: isVisualRtlSequence(unicode),
    };
    if (glyphTexts.size < 65536) glyphTexts.set(unicode, entry);
  }
  return entry;
}

/** The glyphs (as a store) and text items of a page, forms included. */
export function collectStore(page: PdfPage): {
  store: GlyphStore;
  items: TextItem[];
  warnings: string[];
} {
  const ctx = new RunContext();
  const items: TextItem[] = [];
  page.flushDrawing();
  const bytes = contentBytes(page.node.get('Contents'), o => page.context.lookup(o));
  const parsed = parseContent(bytes);
  const store = new GlyphStore(bytes.length / 2);
  parsed.warnings.forEach(w => ctx.warn(w));
  let first = 0;
  let fontName = '';
  let vertical = false;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const finish = () => {
    if (store.count === first) return;
    let text = '';
    for (let i = first; i < store.count; i++) text += store.texts[i];
    let dir = TextDirection.Ltr;
    if (RTL.test(text)) {
      const indices = Array.from({ length: store.count - first }, (_, k) => first + k);
      const logical = visualToLogical(indices, i => store.texts[i]);
      text = logical.order
        .map(k =>
          logicalUnitText(store.texts[indices[k]], store.isVisualOrder(indices[k]), logical.rtl[k])
        )
        .join('');
      dir = logical.dir;
    }
    const d = store.data;
    const a = first * STRIDE;
    const z = (store.count - 1) * STRIDE;
    const size = store.size(first);
    items.push({
      text,
      dir: vertical ? TextDirection.Ttb : dir,
      x: d[a + 8],
      y: d[a + 9],
      width: Math.hypot(d[z + 2] - d[a], d[z + 3] - d[a + 1]),
      height: size,
      fontSize: size,
      fontName,
      angle: store.angle(first),
      bbox: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
    });
  };
  const interpreter = new ContentInterpreter(
    page.resources(),
    initialState(),
    {
      glyphSink: {
        run: (_opIndex, state) => {
          finish();
          first = store.count;
          fontName = state.font?.baseFont ?? state.fontName;
          vertical = !!state.font?.vertical;
          minX = minY = Infinity;
          maxX = maxY = -Infinity;
        },
        glyph: (glyph, corners, size, angle) => {
          if (glyph.unicode === '' && !glyph.isSpace) return;
          for (let k = 0; k < 8; k += 2) {
            const x = corners[k];
            const y = corners[k + 1];
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
          const { text, space, visual } = glyphText(glyph.unicode);
          store.push(
            text,
            fontName,
            items.length,
            glyph.isSpace || space,
            !!glyph.recovered,
            corners,
            size || 1,
            vertical ? -90 : angle,
            visual
          );
        },
      },
    },
    ctx
  );
  interpreter.run(parsed.ops);
  finish();
  return { store, items, warnings: ctx.warnings };
}

/** Collects the glyphs a page shows, forms included, as objects. */
export function collectGlyphs(page: PdfPage): {
  glyphs: TextGlyph[];
  items: TextItem[];
  warnings: string[];
} {
  const { store, items, warnings } = collectStore(page);
  return { glyphs: store.toGlyphs(), items, warnings };
}

const stores = new WeakMap<PageText, GlyphStore>();

/** The glyph store behind a page's text, for search and layout without making glyph objects. */
export function storeOf(text: PageText): GlyphStore {
  return stores.get(text) ?? GlyphStore.from(text.glyphs);
}

/**
 * The text of a page with positions: glyphs, items (one per showing operator), lines and words.
 * Glyph objects, blocks and the reading-order text are made on first access.
 */
export function extractText(page: PdfPage, options: ExtractOptions = {}): PageText {
  const { store, items, warnings } = collectStore(page);
  const box = page.getCropBox();
  const rotation = page.getRotation().angle;
  const view = viewMatrix(box, rotation);
  const lines = layoutLines(store, view, options);
  const rotated = ((Math.round(rotation / 90) % 4) + 4) % 2 === 1;
  let recovered = false;
  for (let i = 0; i < store.count && !recovered; i++) recovered = store.isRecovered(i);
  let glyphs: TextGlyph[] | null = null;
  let blocks: TextBlock[] | null = null;
  let text: string | null = null;
  let lineText: string | null = null;
  const result: PageText = {
    width: rotated ? box.height : box.width,
    height: rotated ? box.width : box.height,
    rotation,
    items,
    get glyphs(): TextGlyph[] {
      return (glyphs ??= store.toGlyphs());
    },
    lines,
    get blocks(): TextBlock[] {
      return (blocks ??= layoutBlocks(lines, store, view));
    },
    get text(): string {
      return (text ??= result.blocks.map(b => b.text).join('\n'));
    },
    get lineText(): string {
      return (lineText ??= lines.map(l => l.text).join('\n'));
    },
    warnings: recovered
      ? [...warnings, 'Some text was recovered from embedded font programs and may be inexact']
      : warnings,
  };
  stores.set(result, store);
  return result;
}

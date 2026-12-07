/**
 * A Word template filled with values and written as a PDF in the browser, without the editor on
 * screen: the .docx is opened, its placeholders (body, headers and footers) are replaced, the
 * result is laid out by the same engine the editor uses, and the pages are drawn as real text.
 * The report says what could not be drawn as text, so a caller can fall back to another route.
 */
import { DocxDocument } from './document';
import { Editor } from './editor';
import { paragraphText } from './model';
import { LayoutEngine, resetMeasurements } from './layout';
import { extraFacesFor } from './pdf-text-export/font-map';
import { fetchFace, FontSet } from './pdf-text-export/font-set';
import { lineMissing } from './pdf-text-export/line-paint';
import { segText } from './pdf-text-export/line-items';
import { primaryFamily } from './pdf-text-export/font-map';
import { unmappedSymbolCodePoints } from './pdf-text-export/symbol-font-translate';
import { fontsOf, registerMetricFonts, registerStandIns } from './pdf-text-export/metric-fonts';
import { DEFAULT_PLACEHOLDER_SYNTAX, fillBlocks, type FillData, type PlaceholderSyntax } from './placeholders';
import { nextTask } from '../core/utils/schedule.util';
import { PdfDocument } from '@contract-core/pdf-library';
import { documentToPdf } from './pdf-export';
import { FallbackReason } from './pdf-text-export/pdf-text-export.enum';
import type { FontLoader, PdfMeta, TextExportOptions, TextExportReport } from './pdf-text-export/pdf-text-export.types';

export interface TemplateValue {
  readonly id: string;
  readonly value: string | null | undefined;
}

export interface TemplateToPdfOptions {
  /** The marks placeholders are written with; the editor's own marks when not given. */
  readonly syntax?: Partial<PlaceholderSyntax>;
  readonly title?: string;
  readonly author?: string;
  readonly export?: TextExportOptions;
}

export interface TemplatePdf {
  readonly bytes: Uint8Array;
  readonly report: TextExportReport;
  /** Every character was drawn as text in a bundled face and every picture was readable. */
  readonly complete: boolean;
  /** Placeholders that stayed in the document because no value was given for them. */
  readonly unfilled: readonly string[];
}

const INCOMPLETE: readonly FallbackReason[] = [
  FallbackReason.MissingGlyph,
  FallbackReason.SymbolFont,
];

/** The values as the data the fill reads: a key without a value is left out, so its marker stays visible. */
function dataOf(values: readonly TemplateValue[]): FillData {
  const data: FillData = {};
  for (const { id, value } of values) if (id && value != null) data[id] = value;
  return data;
}

function syntaxOf(syntax: Partial<PlaceholderSyntax> | undefined): PlaceholderSyntax {
  return {
    start: syntax?.start || DEFAULT_PLACEHOLDER_SYNTAX.start,
    end: syntax?.end || DEFAULT_PLACEHOLDER_SYNTAX.end,
  };
}

/** Fills the body and every header and footer part of the document. */
function fillDocument(doc: DocxDocument, values: readonly TemplateValue[], syntax: PlaceholderSyntax): Editor {
  const editor = new Editor(doc);
  editor.placeholderSyntax = syntax;
  const data = dataOf(values);
  editor.setStory(null);
  fillBlocks(doc.body, [data], editor);
  for (const [id, part] of doc.headers) {
    editor.setStory(`part:${id}`);
    fillBlocks(part.blocks, [data], editor);
  }
  editor.setStory(null);
  return editor;
}

/** The placeholders still in the document after the fill. */
function leftOver(editor: Editor, syntax: PlaceholderSyntax): string[] {
  const found = new Set<string>();
  const re = new RegExp(
    `${escape(syntax.start)}[#/]?([a-zA-Z0-9_.-]+)${escape(syntax.end)}`,
    'g'
  );
  const stories: (string | null)[] = [null, ...[...editor.doc.headers.keys()].map(id => `part:${id}`)];
  for (const story of stories) {
    editor.setStory(story);
    for (const p of editor.paragraphs()) {
      const text = paragraphText(p);
      for (const m of text.matchAll(re)) found.add(m[1]);
    }
  }
  editor.setStory(null);
  return [...found];
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A font loader that reads bytes, as the buffer a browser font face is made from. */
const bufferLoader =
  (load: FontLoader) =>
  async (face: Parameters<FontLoader>[0]): Promise<ArrayBuffer> => {
    const bytes = await load(face);
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  };

/**
 * The document's layout, measured with the faces the PDF draws: laid out once to see which fonts it
 * uses, then again after the metric twins are declared under the Office names and the bundled
 * stand-ins under the names of the other fonts, so the lines break where the PDF draws them.
 */
async function laidOut(doc: DocxDocument, fonts?: FontLoader) {
  const first = new LayoutEngine(doc).layout();
  await nextTask();
  const used = [...fontsOf(first.pages)];
  const loader = fonts && bufferLoader(fonts);
  const faces = extraFacesFor(used);
  const twins = faces.length > 0 && (await registerMetricFonts(faces, loader));
  const release = await registerStandIns(used, loader);
  if (!twins && !release) return first;
  resetMeasurements();
  const again = new LayoutEngine(doc).layout();
  await nextTask();
  if (release) {
    release();
    resetMeasurements();
  }
  return again;
}

export interface TemplateExportPreflight {
  readonly pages: number;
  readonly missingGlyphs: number;
  readonly symbolFonts: number;
  /** Distinct Wingdings/Webdings code points with no Unicode map yet (extend symbol-font-translate). */
  readonly unmappedSymbols: readonly string[];
  /** No bundled-face gaps on a quick layout pass (pictures not checked). */
  readonly likelyComplete: boolean;
}

/** Layout + glyph scan without writing a PDF (upload / dev routing). */
export async function preflightTemplateExport(
  docx: ArrayBuffer | Uint8Array,
  fonts?: FontLoader
): Promise<TemplateExportPreflight> {
  const doc = await DocxDocument.open(docx);
  try {
    const layout = await laidOut(doc, fonts);
    const pdf = await PdfDocument.create();
    const fontSet = await FontSet.load(pdf, fonts ?? fetchFace, extraFacesFor(fontsOf(layout.pages)));
    let missingGlyphs = 0;
    let symbolFonts = 0;
    const unmapped = new Set<string>();
    for (const page of layout.pages) {
      for (const d of page.draws) {
        if (d.t !== 'line') continue;
        for (const seg of d.line.segs) {
          if (seg.kind !== 'text' && seg.kind !== 'label') continue;
          const family = primaryFamily(seg.font.family);
          if (!FontSet.isPictureFont(family)) continue;
          const raw = segText(seg);
          for (const code of unmappedSymbolCodePoints(family, raw)) unmapped.add(code);
        }
        for (const gap of lineMissing(d.line, fontSet)) {
          if (FontSet.isPictureFont(gap.family)) symbolFonts += gap.chars.length;
          else missingGlyphs += gap.chars.length;
        }
      }
    }
    return {
      pages: layout.pages.length,
      missingGlyphs,
      symbolFonts,
      unmappedSymbols: [...unmapped].sort(),
      likelyComplete: missingGlyphs === 0 && symbolFonts === 0,
    };
  } finally {
    doc.dispose();
  }
}

export async function templateToPdf(
  docx: ArrayBuffer | Uint8Array,
  values: readonly TemplateValue[],
  options: TemplateToPdfOptions = {}
): Promise<TemplatePdf> {
  const syntax = syntaxOf(options.syntax);
  const doc = await DocxDocument.open(docx);
  await nextTask();
  try {
    const editor = fillDocument(doc, values, syntax);
    const unfilled = leftOver(editor, syntax);
    const layout = await laidOut(doc, options.export?.fonts);
    const meta: PdfMeta = { title: options.title ?? doc.title ?? '', author: options.author ?? '' };
    const { bytes, report } = await documentToPdf(
      { layout, doc, headingLevel: p => editor.headingLevel(p) },
      meta,
      options.export
    );
    const complete =
      report.rasterPages.length === 0 &&
      !report.fallbacks.some(entry => INCOMPLETE.includes(entry.reason)) &&
      report.notdef.length === 0;
    return { bytes, report, complete, unfilled };
  } finally {
    doc.dispose();
  }
}

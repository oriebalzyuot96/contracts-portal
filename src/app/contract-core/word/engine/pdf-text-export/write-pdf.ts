/**
 * The editor's pages as a PDF of real text: every page of the printed layout drawn by PageWriter,
 * tagged from the document model, with the document's metadata, language, outline and links. A
 * page whose text no bundled face can draw is drawn as a picture instead (when the page copies
 * are given), and the whole document can be asked for as pictures; the report says which.
 * Drawing yields to the browser between pages, so long documents keep the page responsive.
 */
import { PdfDocument, StructureBuilder, StructureType, type PdfPage } from '@contract-core/pdf-library';
import { FitType, setOutline, type OutlineInput } from '@contract-core/pdf-library/interactive';
import { scheduleAfter } from '../../core/utils/schedule.util';
import { applyArchive, outlineTree, PDFA_CONFORMANCE, type OutlineNode } from '../pdf-archive';
import { extraFacesFor } from './font-map';
import { fetchFace, FontSet } from './font-set';
import { Languages } from './language';
import { lineMissing } from './line-paint';
import { objectSources } from './page-objects';
import { PageWriter, resolveInternalLinks, type WriterState } from './page-writer';
import { addCommentNotes, isProtected, protectPdf, untag } from './pdf-extras';
import { drawMarginComments, drawWatermark, MARGIN_COLUMN_PX } from './pdf-overlay';
import {
  FallbackReason,
  ImageQuality,
  MissingGlyphAction,
  PdfComments,
  PdfRenderMode,
} from './pdf-text-export.enum';
import type {
  ExportFrame,
  ExportPage,
  FallbackEntry,
  HeadingMark,
  PdfMeta,
  TextExportOptions,
  TextExportResult,
  TextExportSource,
} from './pdf-text-export.types';
import { loadPicture, PictureStore } from './pictures';
import {
  jpegQuality,
  pagePicture,
  pageCss,
  pageText,
  PARALLEL_PAGES,
  PT_PER_PX,
} from './raster-page';
import { DocumentRoles } from './structure';
import type { Page } from '../layout';
import { fontsOf } from './metric-fonts';

const SLICE_MS = 12;
const nextTask = () => new Promise<void>(resolve => scheduleAfter(resolve, 0));

/** Characters a page needs that no bundled face has, with the fonts they were asked in. */
function pageMissing(page: Page, fonts: FontSet): { entries: FallbackEntry[]; chars: string[] } {
  const found = new Map<string, Set<string>>();
  for (const d of page.draws) {
    if (d.t !== 'line') continue;
    for (const m of lineMissing(d.line, fonts)) {
      const set = found.get(m.family) ?? new Set<string>();
      m.chars.forEach(c => set.add(c));
      found.set(m.family, set);
    }
  }
  const code = (c: string) => `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;
  const entries = [...found].map(([family, chars]) => ({
    page: page.index + 1,
    reason: FontSet.isPictureFont(family) ? FallbackReason.SymbolFont : FallbackReason.MissingGlyph,
    detail: `${family}: ${[...chars].map(code).join(' ')}`,
  }));
  return { entries, chars: [...found.values()].flatMap(set => [...set]) };
}

async function preparePictures(page: Page, pictures: PictureStore): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const d of page.draws) {
    if (d.t === 'anchor')
      for (const s of objectSources(d.inline)) jobs.push(pictures.prepare(s.src, s.w, s.h));
    else if (d.t === 'line')
      for (const s of d.line.segs)
        if (s.kind === 'image' && s.src && !s.shape)
          jobs.push(pictures.prepare(s.src, s.width, s.height ?? s.width));
  }
  await Promise.all(jobs);
}

function outlineInputs(headings: readonly HeadingMark[]): OutlineInput[] {
  const tops = new Map(headings.map((h, i) => [i, h]));
  const entries = headings.map((h, i) => ({ title: h.title, level: h.level, page: i }));
  const build = (nodes: OutlineNode[]): OutlineInput[] =>
    nodes.map(node => {
      const h = tops.get(node.entry.page)!;
      return {
        title: node.entry.title,
        destination: {
          pageIndex: h.pageIndex,
          fit: FitType.Xyz,
          left: null,
          top: h.top,
          zoom: null,
        },
        children: build(node.children),
      };
    });
  return build(outlineTree(entries));
}

/** Draws one page as a picture inside a Figure whose alternative is the page's text. */
async function rasterInto(
  pdf: PdfDocument,
  tags: StructureBuilder,
  copy: ExportPage,
  frame: ExportFrame,
  css: string,
  picture: Promise<Uint8Array> = pagePicture(copy, frame, css),
  extraPx = 0
): Promise<PdfPage> {
  const jpg = await pdf.embedJpg(await picture);
  const w = copy.width * PT_PER_PX;
  const h = copy.height * PT_PER_PX;
  const page = pdf.addPage([w + extraPx * PT_PER_PX, h]);
  const alt = pageText(copy.el) || `Page ${pdf.getPageCount()}`;
  tags.mark(page, StructureType.Figure, { alt }, () =>
    page.drawImage(jpg, { x: 0, y: 0, width: w, height: h })
  );
  return page;
}

export async function layoutToPdf(
  source: TextExportSource,
  meta: PdfMeta,
  options: TextExportOptions = {}
): Promise<TextExportResult> {
  const mode = options.mode ?? PdfRenderMode.Text;
  const quality = options.imageQuality ?? ImageQuality.High;
  const pages = source.layout.pages;
  const copies = source.pages && source.frame ? source.pages : null;
  if (mode === PdfRenderMode.Image && !copies)
    throw new Error('The image export needs the page copies');
  const pdf = await PdfDocument.create();
  const langs = new Languages(source.doc);
  const docLang = meta.lang || langs.document;
  const tags = new StructureBuilder(pdf, { lang: docLang, title: meta.title || undefined });
  pdf.setTitle(meta.title, { showInWindowTitleBar: true });
  if (meta.author) pdf.setAuthor(meta.author);
  pdf.setCreator('Digital Contracts');
  const fonts = await FontSet.load(pdf, options.fonts ?? fetchFace, extraFacesFor(fontsOf(pages)));
  const state: WriterState = {
    pdf,
    tags,
    fonts,
    pictures: new PictureStore(
      pdf,
      options.pictures ?? loadPicture,
      quality === ImageQuality.High ? null : jpegQuality(quality)
    ),
    langs,
    docLang,
    roles: new DocumentRoles(source.doc, source.headingLevel),
    headings: [],
    bookmarks: new Map(),
    internalLinks: [],
    open: [],
    seen: new Set(),
  };
  if (options.paperFill?.kind === 'picture' && pages[0])
    await state.pictures.prepare(options.paperFill.src, pages[0].width, pages[0].height);
  const fallbacks: FallbackEntry[] = [];
  const rasterPages: number[] = [];
  const notdef = new Set<string>();
  const action = options.missingGlyphs ?? MissingGlyphAction.RasterPage;
  const margin = options.comments?.mode === PdfComments.Margin;
  const extraPx = margin ? MARGIN_COLUMN_PX : 0;
  const css = copies ? pageCss() : '';
  const total = pages.length;
  const ahead = new Map<number, Promise<Uint8Array>>();
  const prefetch = (i: number) => {
    if (mode !== PdfRenderMode.Image || !copies?.[i] || ahead.has(i)) return;
    const picture = pagePicture(copies[i], source.frame!, css, quality);
    picture.catch(() => undefined);
    ahead.set(i, picture);
  };
  for (let i = 0; i < PARALLEL_PAGES; i++) prefetch(i);
  let slice = performance.now();
  let at = 0;
  const overlays = (target: PdfPage, widthPx: number, heightPx: number) => {
    if (options.watermark) drawWatermark(target, fonts, options.watermark, widthPx, heightPx);
    if (margin)
      drawMarginComments(
        target,
        fonts,
        options.comments!.items.filter(c => c.pageIndex === at),
        widthPx,
        heightPx
      );
  };
  for (const [i, page] of pages.entries()) {
    at = i;
    prefetch(i + PARALLEL_PAGES);
    const { entries: missing, chars } =
      mode === PdfRenderMode.Text ? pageMissing(page, fonts) : { entries: [], chars: [] };
    const raster =
      mode === PdfRenderMode.Image ||
      (missing.length > 0 && action === MissingGlyphAction.RasterPage && !!copies?.[i]);
    if (mode === PdfRenderMode.Image)
      fallbacks.push({ page: i + 1, reason: FallbackReason.Requested, detail: '' });
    fallbacks.push(...missing);
    if (raster) {
      while (state.open.length) {
        tags.end();
        state.open.pop();
      }
      const picture = ahead.get(i);
      ahead.delete(i);
      const rasterPage = await rasterInto(
        pdf,
        tags,
        copies![i],
        source.frame!,
        css,
        picture,
        extraPx
      );
      overlays(rasterPage, copies![i].width, copies![i].height);
      rasterPages.push(i + 1);
    } else {
      chars.forEach(c => notdef.add(c));
      await preparePictures(page, state.pictures);
      const pdfPage = pdf.addPage([
        (page.width + extraPx) * PT_PER_PX,
        page.height * PT_PER_PX,
      ]);
      new PageWriter(state, page, i, pdfPage).draw(options.paper ?? null, options.paperFill ?? null);
      overlays(pdfPage, page.width, page.height);
    }
    options.onProgress?.(i + 1, total);
    if (performance.now() - slice > (options.sliceMs ?? SLICE_MS)) {
      await nextTask();
      slice = performance.now();
    }
  }
  while (state.open.length) {
    tags.end();
    state.open.pop();
  }
  for (const src of [...new Set(missingPictures(pages, state.pictures))])
    fallbacks.push({ page: src.page, reason: FallbackReason.PictureUnavailable, detail: src.src });
  resolveInternalLinks(state);
  if (state.headings.length && options.outline !== false) {
    setOutline(pdf, outlineInputs(state.headings));
    pdf.catalog.set('PageMode', pdf.context.obj('UseOutlines'));
  }
  if (options.comments?.mode === PdfComments.Annotations)
    addCommentNotes(pdf, options.comments.items);
  fonts.finalize();
  tags.finish();
  if (options.tagged === false && !options.archive) untag(pdf);
  const pdfa = options.archive ? PDFA_CONFORMANCE : null;
  if (options.archive)
    await applyArchive(pdf, { ...meta, lang: docLang }, PDFA_CONFORMANCE, options.now);
  if (!options.archive && isProtected(options.protect)) await protectPdf(pdf, options.protect);
  const bytes = await pdf.save({ useObjectStreams: !options.archive });
  return {
    bytes,
    report: {
      mode,
      pages: total,
      rasterPages,
      fallbacks,
      fonts: fonts.uses(),
      lang: docLang,
      pdfa,
      notdef: [...notdef],
    },
  };
}

function missingPictures(pages: Page[], pictures: PictureStore): { page: number; src: string }[] {
  const out: { page: number; src: string }[] = [];
  for (const page of pages)
    for (const d of page.draws) {
      const srcs =
        d.t === 'anchor'
          ? objectSources(d.inline).map(s => s.src)
          : d.t === 'line'
            ? d.line.segs.filter(s => s.kind === 'image' && s.src && !s.shape).map(s => s.src!)
            : [];
      for (const src of srcs)
        if (pictures.get(src) === null) out.push({ page: page.index + 1, src: src.slice(0, 40) });
    }
  return out.filter((x, i) => out.findIndex(y => y.src === x.src) === i);
}

/** The pages as pictures only, as the image export always made them. */
export async function picturesToPdf(
  pages: ExportPage[],
  frame: ExportFrame,
  meta: PdfMeta & { lang: string },
  onProgress?: (done: number, total: number) => void
): Promise<Uint8Array> {
  const pdf = await PdfDocument.create();
  const tags = new StructureBuilder(pdf, { lang: meta.lang, title: meta.title || undefined });
  pdf.setTitle(meta.title, { showInWindowTitleBar: true });
  if (meta.author) pdf.setAuthor(meta.author);
  pdf.setCreator('Digital Contracts');
  const css = pageCss();
  const pending = pages.slice(0, PARALLEL_PAGES).map(p => pagePicture(p, frame, css));
  for (const [i, page] of pages.entries()) {
    const bytes = await pending[i];
    const next = pages[i + PARALLEL_PAGES];
    if (next) pending.push(pagePicture(next, frame, css));
    const jpg = await pdf.embedJpg(bytes);
    const w = page.width * PT_PER_PX;
    const h = page.height * PT_PER_PX;
    const pdfPage = pdf.addPage([w, h]);
    tags.mark(pdfPage, StructureType.Figure, { alt: pageText(page.el) || `Page ${i + 1}` }, () =>
      pdfPage.drawImage(jpg, { x: 0, y: 0, width: w, height: h })
    );
    onProgress?.(i + 1, pages.length);
  }
  tags.finish();
  return pdf.save();
}

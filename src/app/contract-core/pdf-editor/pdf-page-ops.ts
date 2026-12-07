import { breaksSignatures } from './features/editor-port/save-error.util';
import { applyMetadataEdit, metadataEditAllowed } from './features/document-properties/metadata-edit';
import {
  applyCleanupEdit,
  cleanupEditAllowed,
  cleanupPageAfter,
  cleanupRemap,
} from './features/page-cleanup/page-cleanup-edit';
import type { RemappedField } from './types/page-cleanup.types';
import { PDF_OVERLAY_YIELD_EVERY } from '../shared/doc-scale.constants';
import { yieldToUi } from './features/editor-port/event-loop.util';
import { optimizeSavedPdfIfLarge } from './pdf-page-ops-optimize';
import { imageItemValid } from '@contract-core/pdf-library/tools/image-item-valid';
import type { PdfRect } from './models/geometry-pdf-rect.model';
import { halfTurnRect, rotatedPages, rotateEditAllowed } from './pdf-page-rotate';
import { OverlayTextMode } from './enums/text-replace-overlay-text-mode.enum';
import type { PageEdit } from './types/page-ops-page-edit.types';
import type { PageSize } from './models/page-ops-page-size.model';

const NOTE_ICON_SIZE = 20;
const NOTE_STATE_MODEL = 'Review';
const NOTE_RESOLVED = 'Completed';
const NOTE_OPEN = 'None';

/**
 * Whether the edit can be appended to a signed file without invalidating its signatures: only
 * bookmarks and links (annotations) qualify. Anything that changes page content or the page tree
 * is refused by the library unless the person agreed to break the signatures.
 */
export function keepsSignatures(edit: PageEdit): boolean {
  if (edit.kind === 'outline' || edit.kind === 'noteState') return true;
  if (edit.kind === 'overlay')
    return edit.items.every(
      item =>
        !item.cover &&
        !item.image &&
        !item.vector &&
        !item.chart &&
        !item.erase &&
        !item.text &&
        !item.cells?.length
    );
  return false;
}

/** The message for a page edit that failed: the signed-file refusal, or the general failure. */
export function pageEditFailureKey(error: unknown): string {
  return breaksSignatures(error) ? 'PDF_EDITOR_PAGE_EDIT_SIGNED' : 'PDF_EDITOR_PAGE_EDIT_FAILED';
}

/** Where a field ends up after a page edit: its new page and position, or null when its page is removed. */
export function remapField(
  field: PdfRect & { page: number },
  edit: PageEdit,
  sizeOf: (page: number) => PageSize | null
): RemappedField | null {
  const same = { page: field.page, x: field.x, y: field.y };
  switch (edit.kind) {
    case 'removeBlank':
    case 'crop':
    case 'resize':
      return cleanupRemap(field, edit, sizeOf);
    case 'delete':
      if (field.page === edit.page) return null;
      return field.page > edit.page ? { ...same, page: field.page - 1 } : same;
    case 'move':
      return { ...same, page: movedPage(field.page, edit.page, edit.to) };
    case 'rotate': {
      if (!rotatedPages(edit).has(field.page)) return same;
      const size = sizeOf(field.page);
      if (!size) return same;
      const at =
        edit.degrees === 180 ? halfTurnRect(field, size) : rotateRect(field, size, edit.degrees);
      return { page: field.page, ...at };
    }
    case 'blank':
      return field.page > edit.after ? { ...same, page: field.page + 1 } : same;
    case 'insertPdf':
      return field.page >= edit.at ? { ...same, page: field.page + edit.pages } : same;
    case 'insertImages':
      return field.page >= edit.at ? { ...same, page: field.page + edit.images.length } : same;
    case 'signatures':
      return edit.at !== undefined && field.page >= edit.at
        ? { ...same, page: field.page + 1 }
        : same;
    case 'duplicate':
      return field.page > edit.page ? { ...same, page: field.page + 1 } : same;
    case 'overlay':
    case 'flatten':
    case 'redact':
    case 'replace':
    case 'outline':
    case 'noteState':
    case 'metadata':
      return same;
  }
}

/**
 * The fields that go with their page: those on a deleted page, and, when a replacing file says how
 * many pages it has, those on pages the new file no longer has.
 */
export function fieldsLeavingWith<T extends { readonly page: number }>(
  edit: PageEdit,
  fields: readonly T[]
): T[] {
  if (edit.kind === 'delete') return fields.filter(f => f.page === edit.page);
  if (edit.kind === 'replace' && edit.pages !== undefined) {
    const count = edit.pages;
    return fields.filter(f => f.page >= count);
  }
  return [];
}

/** The page a page lands on when `from` is moved to `to` (its final index). */
export function movedPage(page: number, from: number, to: number): number {
  if (page === from) return to;
  if (from < to && page > from && page <= to) return page - 1;
  if (from > to && page >= to && page < from) return page + 1;
  return page;
}

/**
 * A field's spot on a page turned a quarter: its centre turns with the page, its size stays (a
 * signature box stays a signature box), and it is kept inside the turned page.
 */
export function rotateRect(
  rect: PdfRect,
  page: PageSize,
  degrees: 90 | -90
): { x: number; y: number } {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const [nx, ny] = degrees === 90 ? [page.height - cy, cx] : [cy, page.width - cx];
  const turned = { width: page.height, height: page.width };
  const clamp = (value: number, max: number) => Math.max(0, Math.min(value, Math.max(0, max)));
  return {
    x: clamp(nx - rect.width / 2, turned.width - rect.width),
    y: clamp(ny - rect.height / 2, turned.height - rect.height),
  };
}

/** The page to show once an edit is done, on a document now `count` pages long; null to stay put. */
export function pageAfterEdit(edit: PageEdit, count: number): number | null {
  switch (edit.kind) {
    case 'move':
      return edit.to;
    case 'rotate':
      return edit.page;
    case 'delete':
      return Math.min(edit.page, count - 1);
    case 'overlay':
      return edit.items[0]?.page ?? null;
    case 'blank':
      return edit.after + 1;
    case 'insertPdf':
    case 'insertImages':
      return edit.at;
    case 'signatures':
      return edit.at ?? null;
    case 'duplicate':
      return edit.page + 1;
    case 'replace':
    case 'outline':
    case 'noteState':
    case 'metadata':
      return null;
    case 'flatten':
    case 'redact':
      return edit.items[0]?.page ?? null;
    case 'removeBlank':
    case 'crop':
    case 'resize':
      return cleanupPageAfter(edit, count);
  }
}

/** Whether an edit can be made on a document of `count` pages. */
export function pageEditAllowed(edit: PageEdit, count: number): boolean {
  switch (edit.kind) {
    case 'delete':
      // Last page is allowed: editPdfPages replaces it with a blank instead of an empty file.
      return count >= 1 && edit.page >= 0 && edit.page < count;
    case 'move':
      return (
        edit.page !== edit.to &&
        edit.page >= 0 &&
        edit.to >= 0 &&
        edit.page < count &&
        edit.to < count
      );
    case 'rotate':
      return rotateEditAllowed(edit, count);
    case 'signatures':
      return count > 0 && (edit.at === undefined || (edit.at >= 0 && edit.at <= count));
    case 'insertPdf':
      return edit.pages > 0 && edit.bytes.length > 0 && edit.at >= 0 && edit.at <= count;
    case 'insertImages':
      return (
        edit.images.length > 0 &&
        edit.images.every(imageItemValid) &&
        edit.at >= 0 &&
        edit.at <= count
      );
    case 'overlay':
      return edit.items.length > 0 && edit.items.every(item => item.page >= 0 && item.page < count);
    case 'blank':
      return count > 0 && edit.after >= 0 && edit.after < count;
    case 'duplicate':
      return edit.page >= 0 && edit.page < count;
    case 'flatten':
      return (
        edit.items.length > 0 &&
        edit.items.every(item => item.page >= 0 && item.page < count && item.png.length > 0)
      );
    case 'redact':
      return (
        edit.items.length > 0 &&
        edit.items.every(
          item => item.page >= 0 && item.page < count && item.rect.width > 0 && item.rect.height > 0
        )
      );
    case 'replace':
      return edit.bytes.length > 0;
    case 'removeBlank':
    case 'crop':
    case 'resize':
      return cleanupEditAllowed(edit, count);
    case 'metadata':
      return metadataEditAllowed(edit);
    case 'noteState':
      return (
        edit.items.length > 0 &&
        edit.items.every(item => item.page >= 0 && item.page < count && item.index >= 0)
      );
    case 'outline':
      return (
        edit.entries.length > 0 &&
        edit.entries.every(
          entry => entry.page >= 0 && entry.page < count && entry.title.trim().length > 0
        )
      );
  }
}

/**
 * Applies a page edit to PDF bytes. A signatures page is added last, the size of the last page as
 * it is shown, with `image` (the drawn page) filling it. A signed file is rewritten in full only with
 * `breakSignatures` (the person agreed) or when flattening; otherwise the change is appended.
 */
export async function editPdfPages(
  bytes: Uint8Array,
  edit: PageEdit,
  image?: Uint8Array,
  breakSignatures = false
): Promise<{ bytes: Uint8Array; pages: number }> {
  const {
    PdfArray,
    PdfDocument,
    PdfDict,
    PdfHexString,
    PdfName,
    PdfNumber,
    PdfRef,
    PdfString,
    SaveMode,
    degrees,
    rgb,
  } = await import('@contract-core/pdf-library');
  if (edit.kind === 'replace') {
    const replaced = await PdfDocument.load(edit.bytes, { ignoreEncryption: true });
    return { bytes: edit.bytes, pages: replaced.getPageCount() };
  }
  const doc = await PdfDocument.load(bytes, {
    ignoreEncryption: true,
    updateMetadata: edit.kind !== 'metadata',
  });
  const count = doc.getPageCount();
  if (!pageEditAllowed(edit, count)) throw new Error(`page edit not allowed: ${edit.kind}`);
  switch (edit.kind) {
    case 'rotate': {
      for (const index of rotatedPages(edit)) {
        const page = doc.getPage(index);
        page.setRotation(degrees((((page.getRotation().angle + edit.degrees) % 360) + 360) % 360));
      }
      break;
    }
    case 'delete':
      if (doc.getPageCount() === 1) {
        // Keep a valid PDF: a blank page of the same size stands in for the removed last page.
        const { width, height } = shownSize(doc.getPage(0));
        doc.addPage([width, height]);
        doc.removePage(0);
      } else {
        doc.removePage(edit.page);
      }
      break;
    case 'move':
      doc.movePage(edit.page, edit.to);
      break;
    case 'signatures': {
      const { width, height } = shownSize(
        doc.getPage(Math.max(0, Math.min(count - 1, (edit.at ?? count) - 1)))
      );
      const page =
        edit.at === undefined
          ? doc.addPage([width, height])
          : doc.insertPage(edit.at, [width, height]);
      if (image?.length) {
        const png = await doc.embedPng(image);
        page.drawImage(png, { x: 0, y: 0, width, height });
      }
      break;
    }
    case 'insertPdf': {
      const other = await PdfDocument.load(edit.bytes, { ignoreEncryption: true });
      const copies = await doc.copyPages(other, other.getPageIndices());
      copies.forEach((copy, i) => doc.insertPage(edit.at + i, copy));
      break;
    }
    case 'insertImages': {
      const { insertImagePages } = await import('@contract-core/pdf-library/tools/image-pages');
      await insertImagePages(doc, edit.at, edit.images, edit.options);
      break;
    }
    case 'blank': {
      const { width, height } = shownSize(doc.getPage(edit.after));
      doc.insertPage(edit.after + 1, [width, height]);
      break;
    }
    case 'duplicate': {
      const [copy] = await doc.copyPages(doc, [edit.page]);
      doc.insertPage(edit.page + 1, copy);
      break;
    }
    case 'flatten': {
      // What was hidden must leave the file: no incremental save may keep the old page's bytes.
      doc.context.requireFullRewrite('flattened pages');
      for (const item of [...edit.items].sort((a, b) => b.page - a.page)) {
        const old = doc.getPage(item.page);
        const { width, height } = shownSize(old);
        const flat = doc.insertPage(item.page, [width, height]);
        flat.drawImage(await doc.embedPng(item.png), { x: 0, y: 0, width, height });
        // Links stay clickable: the picture keeps the page's link annotations (only unturned pages,
        // whose link rectangles still match the picture).
        const annots = old.node.lookupMaybe('Annots', PdfArray);
        if (annots && old.getRotation().angle % 360 === 0) {
          const box = old.getCropBox();
          const links = annots
            .asArray()
            .map(ref => doc.context.lookupMaybe(ref, PdfDict))
            .filter((link): link is NonNullable<typeof link> => link?.name('Subtype') === 'Link')
            .map(link => {
              const copy = doc.context.obj({});
              for (const [key, value] of link.rawEntries()) if (key !== 'P') copy.set(key, value);
              copy.set('P', flat.ref);
              return doc.context.register(copy);
            });
          if (links.length && box.x === 0 && box.y === 0)
            flat.node.set(PdfName.of('Annots'), doc.context.obj(links));
        }
        doc.removePage(item.page + 1);
      }
      break;
    }
    case 'redact': {
      const { redact } = await import('@contract-core/pdf-library/content/redact');
      const { userSpaceRect } = await import('./features/redaction/redaction-engine');
      const byPage = new Map<number, PdfRect[]>();
      for (const item of edit.items)
        byPage.set(item.page, [...(byPage.get(item.page) ?? []), item.rect]);
      for (const [index, rects] of byPage) {
        const page = doc.getPage(index);
        redact(
          page,
          rects.map(rect => userSpaceRect(page, rect))
        );
      }
      break;
    }
    case 'removeBlank':
    case 'crop':
    case 'resize':
      await applyCleanupEdit(doc, edit);
      break;
    case 'metadata':
      await applyMetadataEdit(doc, edit);
      break;
    case 'overlay': {
      const writer =edit.items.some(item => item.erase || item.text || item.cells?.length || item.chart)
        ? await import('./features/text-replace/overlay-text-writer')
        : null;
      // Every old line goes first, so no erase reaches what this edit draws.
      const covered = edit.items.map(item =>
        writer && item.erase
          ? writer.eraseText(doc.getPage(item.page), item.erase, edit.report)
          : true
      );
      const fonts = writer ? new writer.OverlayFonts(doc) : null;
      let overlaySteps = 0;
      for (const [index, item] of edit.items.entries()) {
        const page = doc.getPage(item.page);
        const box = page.getCropBox();
        const angle = page.getRotation().angle;
        // Rects are in the page as shown; a turned page draws them turned back so they show upright.
        const place = (r: PdfRect) => {
          const p = stampPlacement(r, box, angle);
          return { x: p.x, y: p.y, width: p.width, height: p.height, rotate: degrees(p.rotate) };
        };
        const toPdf = (r: PdfRect) => unturnedRect(r, box, angle);
        if (item.cover && covered[index]) {
          const { r, g, b } = item.cover.color;
          page.drawRectangle({ ...place(item.cover), color: rgb(r, g, b), borderWidth: 0 });
        }
        if (item.vector) {
          const { writeVectorShape } = await import('./features/shape-vector/shape-vector-writer');
          writeVectorShape(page, item.vector);
        }
        if (item.chart) {
          const { writeChart } = await import('./features/charts/chart-vector-writer');
          writeChart(page, item.chart.marks, item.chart.rect, item.chart.palette);
          const face = fonts?.face(item.chart.label) ?? null;
          if (face) {
            const { writeChartLabels } = await import('./features/charts/chart-label-writer');
            writeChartLabels(page, face, item.chart.marks, item.chart.rect, item.chart.label);
          }
        }
        const font = item.text && fonts ? fonts.face(item.text) : null;
        const shown =
          !!writer && !!font && !!item.text && item.text.mode === OverlayTextMode.Visible
            ? writer.writeOverlayText(page, font, item.text)
            : false;
        if (!shown && item.image?.png.length) {
          const png = await doc.embedPng(item.image.png);
          page.drawImage(png, place(item.image.rect));
          if (writer && font && item.text)
            writer.writeOverlayText(page, font, { ...item.text, mode: OverlayTextMode.Hidden });
          for (const cell of item.cells ?? []) {
            const cellFont = fonts?.get(cell.font);
            if (writer && cellFont)
              writer.writeOverlayText(page, cellFont, { ...cell, mode: OverlayTextMode.Hidden });
          }
        }
        else if (writer && font && item.text?.mode === OverlayTextMode.Hidden && !shown)
          writer.writeOverlayText(page, font, item.text);
        if (++overlaySteps % PDF_OVERLAY_YIELD_EVERY === 0) await yieldToUi();
        if (item.link?.url) {
          const target = internalLinkPage(item.link.url);
          if (target !== null && (target < 1 || target > count)) continue;
          const r = toPdf(item.link.rect);
          const action =
            target === null
              ? { A: { Type: 'Action', S: 'URI', URI: PdfString.of(item.link.url) } }
              : { Dest: [doc.getPage(target - 1).ref, PdfName.of('Fit')] };
          const annot = doc.context.register(
            doc.context.obj({
              Type: 'Annot',
              Subtype: 'Link',
              Rect: [r.x, r.y, r.x + r.width, r.y + r.height],
              Border: [0, 0, 0],
              ...action,
            })
          );
          const annots = page.node.lookupMaybe('Annots', PdfArray);
          if (annots) annots.push(annot);
          else page.node.set(PdfName.of('Annots'), doc.context.obj([annot]));
        }
        if (item.note) {
          const { addTextNote } = await import('@contract-core/pdf-library/interactive/annotation-markup');
          const r = toPdf(item.note.rect);
          const { r: red, g, b } = item.note.color;
          const added = addTextNote(doc, item.page, {
            x: r.x,
            y: r.y + r.height - NOTE_ICON_SIZE,
            contents: item.note.text,
            color: rgb(red, g, b),
            popup: false,
          });
          if (item.note.resolved) {
            added.dict.set('StateModel', PdfString.of(NOTE_STATE_MODEL));
            added.dict.set('State', PdfString.of(NOTE_RESOLVED));
          }
        }
      }
      fonts?.finalize();
      break;
    }
    case 'noteState': {
      for (const item of edit.items) {
        const annots = doc.getPage(item.page).node.lookupMaybe('Annots', PdfArray);
        const raw = annots?.asArray()[item.index];
        const note = raw ? doc.context.lookupMaybe(raw, PdfDict) : undefined;
        if (!note || note.name('Subtype') !== 'Text') continue;
        if (item.text !== undefined) note.set('Contents', PdfString.of(item.text));
        if (item.resolved !== undefined) {
          note.set('StateModel', PdfString.of(NOTE_STATE_MODEL));
          note.set('State', PdfString.of(item.resolved ? NOTE_RESOLVED : NOTE_OPEN));
        }
      }
      break;
    }
    case 'outline': {
      const outlinesKey = PdfName.of('Outlines');
      const stored = doc.catalog.get(outlinesKey);
      let outlines = doc.catalog.lookupMaybe(outlinesKey, PdfDict);
      let outlinesRef: import('@contract-core/pdf-library').PdfRef;
      if (stored instanceof PdfRef && outlines) {
        outlinesRef = stored;
      } else {
        outlines ??= doc.context.obj({ Type: 'Outlines', Count: 0 });
        outlinesRef = doc.context.register(outlines);
        doc.catalog.set(outlinesKey, outlinesRef);
      }
      const lastKey = PdfName.of('Last');
      let last = outlines.get(lastKey);
      for (const entry of edit.entries) {
        const item = doc.context.obj({
          Title: PdfHexString.fromText(entry.title.trim()),
          Parent: outlinesRef,
          Dest: [doc.getPage(entry.page).ref, PdfName.of('Fit')],
        });
        const itemRef = doc.context.register(item);
        if (last instanceof PdfRef) {
          item.set(PdfName.of('Prev'), last);
          doc.context.lookup(last, PdfDict).set(PdfName.of('Next'), itemRef);
        } else {
          outlines.set(PdfName.of('First'), itemRef);
        }
        outlines.set(lastKey, itemRef);
        last = itemRef;
      }
      const shown = outlines.lookupMaybe(PdfName.of('Count'), PdfNumber)?.asNumber() ?? 0;
      outlines.set(PdfName.of('Count'), PdfNumber.of(Math.max(0, shown) + edit.entries.length));
      break;
    }
  }
  // An appended update would keep the old properties in the file, so they are always rewritten.
  const rewritesAll = edit.kind === 'flatten' || edit.kind === 'redact';
  const fullRewrite = breakSignatures || rewritesAll || edit.kind === 'metadata';
  const saved = await doc.save(
    fullRewrite
      ? { mode: SaveMode.Full, allowBreakingSignatures: breakSignatures || rewritesAll }
      : {}
  );
  const pages = doc.getPageCount();
  return { bytes: await optimizeSavedPdfIfLarge(saved, pages), pages };
}

/** The page (1-based) a `page:N` link opens; null for a web or mail link. */
export function internalLinkPage(url: string): number | null {
  const match = /^page:(\d+)$/.exec(url.trim());
  return match ? +match[1] : null;
}

/**
 * Where a picture is drawn so it shows upright at `rect` (points from the shown page's top-left)
 * on a page turned by `angle`: the corner it is drawn from, its size, and its turn (anticlockwise).
 */
export function stampPlacement(
  rect: PdfRect,
  box: { x: number; y: number; width: number; height: number },
  angle: number
): { x: number; y: number; width: number; height: number; rotate: number } {
  const { x: sx, y: sy, width, height } = rect;
  const turn = (((angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
  const at = (x: number, y: number, rotate: number) => ({
    x: box.x + x,
    y: box.y + y,
    width,
    height,
    rotate,
  });
  switch (turn) {
    case 90:
      return at(sy + height, sx, 90);
    case 180:
      return at(box.width - sx, sy + height, 180);
    case 270:
      return at(box.width - sy - height, box.height - sx, 270);
    default:
      return at(sx, box.height - sy - height, 0);
  }
}

/**
 * A rect of the page as shown (top-left origin), as the axis-aligned rect it covers on the page
 * itself (PDF bottom-left origin, before the page's turn), for annotation rectangles.
 */
export function unturnedRect(
  rect: PdfRect,
  box: { x: number; y: number; width: number; height: number },
  angle: number
): { x: number; y: number; width: number; height: number } {
  const turn = (((angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
  const { x: sx, y: sy, width: w, height: h } = rect;
  switch (turn) {
    case 90:
      return { x: box.x + sy, y: box.y + sx, width: h, height: w };
    case 180:
      return { x: box.x + box.width - sx - w, y: box.y + sy, width: w, height: h };
    case 270:
      return { x: box.x + box.width - sy - h, y: box.y + box.height - sx - w, width: h, height: w };
    default:
      return { x: box.x + sx, y: box.y + box.height - sy - h, width: w, height: h };
  }
}

/** A page's size as it is shown, its rotation applied. */
export function shownSize(page: {
  getSize(): PageSize;
  getRotation(): { angle: number };
}): PageSize {
  const { width, height } = page.getSize();
  return Math.abs(page.getRotation().angle) % 180 === 90
    ? { width: height, height: width }
    : { width, height };
}

export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/^data:[^,]*,/, '').replace(/\s/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

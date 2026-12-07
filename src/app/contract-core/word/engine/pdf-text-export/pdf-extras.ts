/**
 * Finishing touches the export options ask for: dropping the tags, comments as sticky notes,
 * and encryption with an open password and permissions.
 */
import type { PdfDocument } from '@contract-core/pdf-library';
import { addTextNote } from '@contract-core/pdf-library/interactive';
import { PdfPermission } from '@contract-core/pdf-library/enums/protect-pdf-permission.enum';
import { permissionBits } from '@contract-core/pdf-library/protect/permissions';
import type { Comment } from '../comments';
import type { Page } from '../layout';
import type { Paragraph } from '../model';
import { commentLines } from './pdf-overlay';
import type { ExportComment, PdfProtection } from './pdf-text-export.types';
import { PT_PER_PX } from './raster-page';

const NOTE_INSET_PT = 28;

/** Removes the structure tree and the tagged mark, leaving the pages as plain content. */
export function untag(pdf: PdfDocument): void {
  pdf.catalog.delete('StructTreeRoot');
  pdf.catalog.delete('MarkInfo');
  for (let i = 0; i < pdf.getPageCount(); i++) {
    const node = pdf.getPage(i).node;
    node.delete('StructParents');
    node.delete('Tabs');
  }
}

/** One sticky note per comment, beside the line its range starts on. */
export function addCommentNotes(pdf: PdfDocument, comments: readonly ExportComment[]): void {
  for (const c of comments) {
    if (c.pageIndex >= pdf.getPageCount()) continue;
    const size = pdf.getPage(c.pageIndex).getSize();
    const text = commentLines(c)
      .map(l => l.text)
      .join('\n');
    addTextNote(pdf, c.pageIndex, {
      x: size.width - NOTE_INSET_PT,
      y: Math.max(0, size.height - c.y * PT_PER_PX - 20),
      contents: text,
      author: c.author,
      popup: false,
    });
  }
}

/** The AES-256 protection, with the rights the choices leave on. */
export async function protectPdf(pdf: PdfDocument, protect: PdfProtection): Promise<void> {
  const rights: PdfPermission[] = [PdfPermission.Accessibility];
  if (protect.allowPrint) rights.push(PdfPermission.Print, PdfPermission.PrintHighQuality);
  if (protect.allowCopy) rights.push(PdfPermission.Copy);
  if (protect.allowModify) rights.push(PdfPermission.Modify, PdfPermission.Assemble, PdfPermission.FillForms);
  if (protect.allowAnnotate) rights.push(PdfPermission.Annotate);
  await pdf.encrypt({
    userPassword: protect.openPassword,
    ownerPassword: protect.permissionsPassword || crypto.randomUUID(),
    permissions: permissionBits(rights),
  });
}

/** Whether the choices ask for any protection at all. */
export function isProtected(p: PdfProtection | null | undefined): p is PdfProtection {
  return (
    !!p &&
    (!!p.openPassword ||
      !!p.permissionsPassword ||
      !p.allowPrint ||
      !p.allowCopy ||
      !p.allowModify ||
      !p.allowAnnotate)
  );
}

/**
 * The comments of a document placed on the exported pages: each top-level comment on the page
 * where its range starts, with its replies. Comments whose paragraph is not in `pages` are left out.
 */
export function placeComments(
  pages: readonly Page[],
  comments: readonly Comment[],
  paragraphOf: (id: string) => Paragraph | null
): ExportComment[] {
  const out: ExportComment[] = [];
  for (const c of comments) {
    if (c.parent) continue;
    const para = paragraphOf(c.id);
    if (!para) continue;
    for (const [pageIndex, page] of pages.entries()) {
      const hit = page.draws.find(d => d.t === 'line' && d.para === para);
      if (!hit || hit.t !== 'line') continue;
      out.push({
        pageIndex,
        y: hit.y,
        author: c.author,
        date: c.date,
        text: c.text,
        replies: comments
          .filter(r => r.parent === c.id)
          .map(r => ({ author: r.author, text: r.text })),
      });
      break;
    }
  }
  return out;
}

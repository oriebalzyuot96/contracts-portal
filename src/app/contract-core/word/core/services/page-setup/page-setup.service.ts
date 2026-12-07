import { inject, Injectable, signal } from '@angular/core';
import { Paragraph, walkParagraphs } from '../../../engine/model';
import { PageGeometry, readSectionExtras, readSectionLayout, SectionExtras, SectionLayout, TWIPS_PER_CM } from '../../../engine/page-setup';
import { child, onOff } from '../../../engine/xml';
import { PageSetupScope } from '../../enums/page-setup.enum';
import { PageSetupRequest, PageSetupValues } from '../../models/page-setup.models';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';

const TWIPS_PER_PT = 20;
/** Centimetres are shown to two decimals. */
const round = (cm: number) => Math.round(cm * 100) / 100;

/**
 * Word's Page Setup: paper size, orientation and margins of the section at the caret or of the
 * whole document. It edits w:sectPr (w:pgSz, w:pgMar) as one undo step. Margins are entered as
 * start/end and saved as the physical w:left / w:right: in a right-to-left document start is right.
 */
@Injectable()
export class PageSetupService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  readonly request = signal<PageSetupRequest | null>(null);

  show(): void {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly() || this.session.untracked()) return;
    if (ed.story) return this.feedback.info('WORD_EDITOR_MSG_PAGE_SETUP_BODY_ONLY');
    const rtl = this.isRtl();
    const g = ed.pageGeometry(this.currentSection());
    const cm = (twips: number) => round(twips / TWIPS_PER_CM);
    // The dialog keeps the paper portrait and swaps it for landscape.
    const short = Math.min(g.width, g.height);
    const long = Math.max(g.width, g.height);
    const landscape = g.width > g.height;
    const extras = readSectionExtras(this.sectPrOf(this.currentSection()));
    const options = ed.pageOptions();
    this.request.set({
      rtl,
      sections: ed.sectionSources().length,
      hasSelection: !ed.collapsed,
      values: {
        paperWidth: cm(short), paperHeight: cm(long), landscape,
        top: cm(g.top), bottom: cm(g.bottom), start: cm(rtl ? g.right : g.left), end: cm(rtl ? g.left : g.right),
        ...readSectionLayout(this.sectPrOf(this.currentSection())),
        gutter: round(extras.gutter / TWIPS_PER_CM), gutterPosition: options.gutterAtTop ? 'top' : 'side', mirror: options.mirrorMargins, vAlign: extras.vAlign,
      },
    });
  }

  close(): void {
    this.request.set(null);
    this.session.focus();
  }

  /** The w:pgSz / w:pgMar values for the dialog's values. */
  geometry(v: PageSetupValues, rtl: boolean): PageGeometry {
    const tw = (cm: number) => cm * TWIPS_PER_CM;
    const [w, h] = v.landscape ? [v.paperHeight, v.paperWidth] : [v.paperWidth, v.paperHeight];
    return {
      width: tw(w), height: tw(h), landscape: v.landscape,
      top: tw(v.top), bottom: tw(v.bottom), left: tw(rtl ? v.end : v.start), right: tw(rtl ? v.start : v.end),
    };
  }

  /** Signature fields that would fall outside the new page size; their point positions do not change. */
  fieldsOutside(g: PageGeometry, scope: PageSetupScope): number {
    const view = this.session.view;
    if (!view) return 0;
    const targets = new Set(this.targets(scope));
    const w = g.width / TWIPS_PER_PT;
    const h = g.height / TWIPS_PER_PT;
    return this.session.fields().filter((f) => targets.has(view.pageSection(f.page)) && (f.x + f.width > w + 0.5 || f.y + f.height > h + 0.5)).length;
  }

  apply(v: PageSetupValues, scope: PageSetupScope, rtl: boolean): void {
    const ed = this.session.editor;
    if (!ed) return;
    const g = this.geometry(v, rtl);
    const outside = this.fieldsOutside(g, scope);
    this.request.set(null);
    const layout: SectionLayout = { columns: v.columns, pageFormat: v.pageFormat, pageStart: v.pageStart, lineNumbers: v.lineNumbers, lineNumberStep: v.lineNumberStep, lineNumberStart: v.lineNumberStart, border: v.border };
    const extras: SectionExtras = { gutter: v.gutter * TWIPS_PER_CM, gutterRight: rtl && v.gutterPosition === 'side', vAlign: v.vAlign };
    this.session.run((e) => e.group(() => {
      const part = scope === PageSetupScope.FromHere ? 'here' : scope === PageSetupScope.Selection ? 'selection' : null;
      const targets = (part && e.splitSectionsFor(part)) || this.targets(scope);
      e.setPageGeometry(targets, g);
      e.setSectionLayout(targets, layout);
      e.setSectionExtras(targets, extras);
      e.setPageOptions({ mirrorMargins: v.mirror, gutterAtTop: v.gutterPosition === 'top' });
    }));
    if (outside) this.feedback.info('WORD_EDITOR_MSG_PAGE_SETUP_FIELDS_OUTSIDE', { n: outside });
    else this.feedback.info('WORD_EDITOR_MSG_PAGE_SETUP_APPLIED');
  }

  private sectPrOf(source: Paragraph | null): Element | null {
    return source ? child(source.pPr, 'sectPr') : (this.session.doc?.finalSectPr ?? null);
  }

  private currentSection(): Paragraph | null {
    const ed = this.session.editor;
    return ed ? ed.sectionSource(ed.sel.focus.pid) : null;
  }

  private targets(scope: PageSetupScope): (Paragraph | null)[] {
    const ed = this.session.editor;
    if (!ed) return [];
    const all = ed.sectionSources();
    if (scope === PageSetupScope.Document) return all;
    if (scope === PageSetupScope.FromHere) return all.slice(Math.max(0, all.indexOf(this.currentSection())));
    return [this.currentSection()];
  }

  /** The section's own direction, else the direction of the document's first paragraph. */
  private isRtl(): boolean {
    const { editor: ed, doc } = this.session;
    if (!ed || !doc) return false;
    const source = this.currentSection();
    const sect = source ? child(source.pPr, 'sectPr') : doc.finalSectPr;
    if (onOff(child(sect, 'bidi'))) return true;
    for (const p of walkParagraphs(doc.body)) return !!doc.styles.para(p.pPr).bidi;
    return false;
  }
}

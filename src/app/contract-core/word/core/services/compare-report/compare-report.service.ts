import { inject, Injectable, signal } from '@angular/core';
import { CompareReport, compareReport } from '../../../engine/compare-report';
import { Version } from '../../models/version.models';
import { runWithBusySignal } from '../../utils/busy.util';
import { formatDateTime } from '../../utils/date.util';
import { baseName, downloadBlob } from '../../utils/download.util';
import { Cue } from '../../enums/cue.enum';
import { TextDirection } from '../../enums/text-direction.enum';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { I18nService } from '../i18n/i18n.service';
import { SecureFileService } from '../secure-file/secure-file.service';
import { SoundService } from '../sound/sound.service';
import { VersionsService } from '../versions/versions.service';
import type { ReportTexts } from './models/compare-report.model';
import { ReportKind } from '../../../engine/compare-report.enum';
import { REPORT_PAGE } from './constants/compare-report.constants';

/**
 * The report is a printed page, so its colours are print colours, the same in every theme: Word's
 * own green underline for insertions and red strike-through for deletions.
 */
const PRINT = {
  ink: '#1f2328',
  muted: '#57606a',
  line: '#d0d7de',
  ins: '#1a7f37',
  insBg: '#e6f4ea',
  del: '#c62828',
  delBg: '#fdecea',
};
const FONT = "'Segoe UI', Tahoma, Arial, sans-serif";

/**
 * The report as A4 page elements: a summary header, then each changed paragraph with insertions
 * underlined in green and deletions struck through in red. `fits` says whether a page still fits
 * its content; a paragraph that does not fit moves to the next page.
 */
export function reportPages(
  doc: Document,
  report: CompareReport,
  texts: ReportTexts,
  fits: (page: HTMLElement) => boolean
): HTMLElement[] {
  const { width, height, margin } = REPORT_PAGE;
  const pages: HTMLElement[] = [];
  const newPage = () => {
    const page = doc.createElement('div');
    page.dir = texts.rtl ? 'rtl' : 'ltr';
    page.setAttribute('data-report-page', String(pages.length + 1));
    page.style.cssText = `box-sizing:border-box;width:${width}px;height:${height}px;padding:${margin}px;background:#ffffff;color:${PRINT.ink};font:13px/1.6 ${FONT};overflow:hidden`;
    pages.push(page);
    return page;
  };
  let page = newPage();
  const head = doc.createElement('header');
  head.style.cssText = `border-bottom:2px solid ${PRINT.line};padding-bottom:12px;margin-bottom:16px`;
  const h1 = doc.createElement('h1');
  h1.textContent = texts.title;
  h1.style.cssText = 'margin:0 0 4px;font-size:20px';
  const sub = doc.createElement('p');
  sub.textContent = texts.subtitle;
  sub.style.cssText = `margin:0;color:${PRINT.muted}`;
  const sum = doc.createElement('p');
  sum.setAttribute('data-report-summary', '');
  sum.textContent = texts.summary;
  sum.style.cssText = 'margin:8px 0 0;font-weight:600';
  const legend = doc.createElement('p');
  legend.style.cssText = `margin:6px 0 0;color:${PRINT.muted}`;
  legend.append(
    mark(doc, texts.legendIns, 'ins'),
    doc.createTextNode('   '),
    mark(doc, texts.legendDel, 'del')
  );
  head.append(h1, sub, sum, legend);
  page.appendChild(head);
  if (!report.paragraphs.length) {
    const none = doc.createElement('p');
    none.textContent = texts.empty;
    page.appendChild(none);
  }
  for (const para of report.paragraphs) {
    const p = doc.createElement('p');
    p.dir = para.rtl ? 'rtl' : 'ltr';
    p.style.cssText = `margin:0 0 10px;padding:6px 10px;border-inline-start:3px solid ${PRINT.line};white-space:pre-wrap;text-align:start`;
    for (const s of para.segments)
      p.appendChild(
        s.kind === ReportKind.Same ? doc.createTextNode(s.text) : mark(doc, s.text, s.kind)
      );
    page.appendChild(p);
    if (!fits(page) && page.childElementCount > 1) {
      page.removeChild(p);
      page = newPage();
      page.appendChild(p);
    }
  }
  return pages;
}

function mark(doc: Document, text: string, kind: 'ins' | 'del'): HTMLElement {
  const el = doc.createElement(kind);
  el.textContent = text;
  el.style.cssText =
    kind === 'ins'
      ? `color:${PRINT.ins};background:${PRINT.insBg};text-decoration:underline`
      : `color:${PRINT.del};background:${PRINT.delBg};text-decoration:line-through`;
  return el;
}

/** Versions > Compare report: the differences from a saved version as a PDF, the document unchanged. */
@Injectable()
export class CompareReportService {
  private readonly session = inject(EditorSessionService);
  private readonly versions = inject(VersionsService);
  private readonly secure = inject(SecureFileService);
  private readonly feedback = inject(FeedbackService);
  private readonly sound = inject(SoundService);
  private readonly i18n = inject(I18nService);
  readonly busy = signal(false);

  /** The comparison of the open document with a version, or null when the version cannot be read. */
  async build(version: Version): Promise<CompareReport | null> {
    const doc = this.session.doc;
    const blob = await this.versions.data(version.id);
    if (!doc || !blob) return null;
    const file = await this.secure.unlock(
      new Uint8Array(await blob.arrayBuffer()),
      this.session.fileName()
    );
    if (!file) return null;
    const { DocxDocument } = await import('../../../engine/document');
    const old = await DocxDocument.open(file.data);
    try {
      return compareReport(old.body, doc.body);
    } finally {
      old.dispose();
    }
  }

  texts(report: CompareReport, version: Version): ReportTexts {
    const t = this.i18n.t.bind(this.i18n);
    const time = formatDateTime(version.time, this.i18n.dateLocale);
    return {
      title: t('WORD_EDITOR_COMPARE_REPORT_TITLE', { name: baseName(this.session.fileName()) }),
      subtitle: t('WORD_EDITOR_COMPARE_REPORT_SUBTITLE', {
        time,
        author: version.author,
        now: formatDateTime(Date.now(), this.i18n.dateLocale),
      }),
      summary: t('WORD_EDITOR_COMPARE_REPORT_SUMMARY', {
        ins: report.insertions,
        del: report.deletions,
        insWords: report.insertedWords,
        delWords: report.deletedWords,
        paras: report.paragraphs.length,
      }),
      legendIns: t('WORD_EDITOR_COMPARE_REPORT_INSERTED'),
      legendDel: t('WORD_EDITOR_COMPARE_REPORT_DELETED'),
      empty: t('WORD_EDITOR_COMPARE_REPORT_NONE'),
      rtl: this.i18n.dir === TextDirection.Rtl,
    };
  }

  exportPdf(version: Version): Promise<void> {
    return runWithBusySignal(this.busy, async () => {
      const host = document.createElement('div');
      try {
        const report = await this.build(version);
        if (!report) return this.feedback.info('WORD_EDITOR_MSG_VERSION_UNREADABLE');
        host.style.cssText =
          'position:fixed;left:-10000px;top:0;visibility:hidden;pointer-events:none';
        document.body.appendChild(host);
        const fits = (page: HTMLElement) => {
          if (!page.isConnected) host.appendChild(page);
          return page.scrollHeight <= page.clientHeight;
        };
        const pages = reportPages(document, report, this.texts(report, version), fits);
        const { pagesToPdf } = await import('../../../engine/pdf-export');
        const { width, height } = REPORT_PAGE;
        const name = `${baseName(this.session.fileName())}-${this.i18n.t('WORD_EDITOR_COMPARE_REPORT_FILE')}`;
        const bytes = await pagesToPdf(
          pages.map(el => ({ el, source: el, width, height })),
          { className: '', style: '' },
          { title: name, author: this.session.author() ?? '' }
        );
        downloadBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), `${name}.pdf`);
        this.sound.play(Cue.Success);
      } catch (err) {
        this.feedback.fail(err, 'WORD_EDITOR_ERR_EXPORT_PDF');
      } finally {
        host.remove();
      }
    });
  }
}

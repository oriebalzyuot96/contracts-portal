import { computed, inject, Injectable, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { PdfDocument } from '@contract-core/pdf-library';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { baseName } from '../../../image-tools/file-names.util';
import { injectIsRtl } from '../../../safety-shared/feature-direction';
import { TextFontFile } from '../../../../enums/text-replace-text-font-file.enum';
import { TEXT_FONT_LOADER } from '../../../text-replace/text-font-loader.token';
import { CHANGE_KIND_KEYS, COMPARE_NOTE_KEYS } from '../../../../constants/compare-versions.constants';
import { reportCounts } from '../../compare-report.util';
import { writeCompareReport } from '../../compare-report-writer';
import { REPORT_MAX_CHANGES } from '../../../../constants/compare-versions-2.constants';
import type { ReportTexts, ReportVersion } from '../../../../types/compare-versions-compare-report.types';
import { VersionSide } from '../../../../enums/compare-versions-version-side.enum';
import { CompareVersionsService } from '../compare-versions/compare-versions.service';

const REPORT_SUFFIX = 'comparison-report';

/**
 * The comparison shown in the compare tab, written as a PDF report and handed to the person,
 * named after the open document. Its words follow the language of the screen.
 */
@Injectable()
export class CompareReportService {
  private readonly compare = inject(CompareVersionsService);
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly loadFont = inject(TEXT_FONT_LOADER);
  private readonly translate = inject(TranslateService);
  private readonly rtl = injectIsRtl();

  readonly status = signal(TaskStatus.Idle);
  readonly ready = computed(
    () => !!this.compare.comparison() && this.status() !== TaskStatus.Working
  );

  /** Writes the report and saves it; false when there is nothing to report or it failed. */
  async download(): Promise<boolean> {
    const comparison = this.compare.comparison();
    if (!comparison || this.status() === TaskStatus.Working) return false;
    this.status.set(TaskStatus.Working);
    try {
      const [regular, bold, earlier, later] = await Promise.all([
        this.loadFont(TextFontFile.Sans),
        this.loadFont(TextFontFile.SansBold),
        this.version(VersionSide.Earlier),
        this.version(VersionSide.Later),
      ]);
      const rtl = this.rtl();
      const bytes = await writeCompareReport(
        { comparison, earlier, later, made: this.date(new Date()), texts: this.texts(), rtl },
        { regular, bold }
      );
      const name = baseName(this.host.fileName() || this.compare.fileName() || 'document');
      this.host.saveFile(bytes, `${name}-${REPORT_SUFFIX}.pdf`);
      this.status.set(TaskStatus.Done);
      return true;
    } catch {
      this.status.set(TaskStatus.Failed);
      return false;
    }
  }

  private async version(side: VersionSide): Promise<ReportVersion> {
    const chosen = side === this.compare.chosenSide();
    const name = chosen
      ? this.compare.fileName()
      : this.host.fileName() || this.translate.instant('PDF_EDITOR_CMP_REPORT_OPEN_FILE');
    let date: Date | undefined;
    const bytes = this.compare.bytesOf(side);
    if (bytes) {
      try {
        const doc = await PdfDocument.load(bytes.slice(), {
          updateMetadata: false,
          ignoreEncryption: true,
        });
        date = doc.getModificationDate() ?? doc.getCreationDate();
      } catch {
        date = undefined;
      }
    }
    const modified = chosen ? this.compare.chosenModified() : null;
    if (!date && modified) date = new Date(modified);
    return { name, date: date ? this.date(date) : '' };
  }

  private date(value: Date): string {
    const locale = this.rtl() ? 'ar-u-nu-latn-ca-gregory' : 'en-GB';
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
      value
    );
  }

  private texts(): ReportTexts {
    const t = (key: string, params?: Record<string, unknown>): string =>
      this.translate.instant(key, params);
    const comparison = this.compare.comparison()!;
    return {
      title: t('PDF_EDITOR_CMP_REPORT_TITLE'),
      earlier: t('PDF_EDITOR_CMP_EARLIER'),
      later: t('PDF_EDITOR_CMP_LATER'),
      made: t('PDF_EDITOR_CMP_REPORT_MADE'),
      summary: t('PDF_EDITOR_CMP_SUMMARY'),
      same: t('PDF_EDITOR_CMP_SAME'),
      counts: reportCounts(comparison.summary).map(([key, n]) => t(key, { n })),
      notes: comparison.notes.map(note => t(COMPARE_NOTE_KEYS[note])),
      changes: t('PDF_EDITOR_CMP_REPORT_CHANGES'),
      removedMark: '−',
      addedMark: '+',
      page: n => t('PDF_EDITOR_COMPARE_PAGE', { n }),
      kind: kind => t(CHANGE_KIND_KEYS[kind]),
      capped: listed =>
        t('PDF_EDITOR_CMP_REPORT_CAPPED', {
          n: listed,
          total: comparison.changes.length,
          max: REPORT_MAX_CHANGES,
        }),
    };
  }
}

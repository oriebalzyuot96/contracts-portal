import { computed, inject, Injectable, signal } from '@angular/core';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import type { PdfPageSize } from '../../../../types/pdf-feature-host.types';
import { DigitSystem } from '../../../../enums/page-stamps-digit-system.enum';
import { StampFont } from '../../../../enums/page-stamps-stamp-font.enum';
import { writeStamps } from '../../../page-stamps/page-stamp-writer';
import { BATES_ARTIFACT } from '../../../../constants/page-stamps-4.constants';
import type { PlannedStamp } from '../../../../types/page-stamps.types';
import { StampFontsService } from '../../../page-stamps/services/stamp-fonts/stamp-fonts.service';
import { batesIssue, batesText, planBates } from '../../bates.util';
import { DEFAULT_BATES } from '../../../../constants/page-numbering.constants';
import { NumberingResult } from '../../../../enums/page-numbering-numbering-result.enum';
import type { BatesSettings } from '../../../../types/page-numbering.types';
import { NumberingCommitService } from '../numbering-commit/numbering-commit.service';

const FALLBACK_PAGE: PdfPageSize = { width: 595, height: 842 };
const APPLIED_NOTICE = 'PDF_EDITOR_BATES_APPLIED';

/** A running number (Bates) drawn on the pages, with its preview on the page being looked at. */
@Injectable()
export class BatesService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly fonts = inject(StampFontsService);
  private readonly commit = inject(NumberingCommitService);

  readonly settings = signal<BatesSettings>({
    ...DEFAULT_BATES,
    digits: this.host.lang().startsWith('ar') ? DigitSystem.ArabicIndic : DigitSystem.Latin,
  });
  readonly font = signal<StampFont>(StampFont.PlexSansArabic);

  private readonly pages = computed<PdfPageSize[]>(() =>
    Array.from(
      { length: this.host.pagesCount() },
      (_, index) => this.host.pageSize(index) ?? FALLBACK_PAGE
    )
  );
  readonly pageSize = computed<PdfPageSize>(
    () => this.pages()[this.host.currentPage()] ?? FALLBACK_PAGE
  );
  readonly issue = computed(() => batesIssue(this.settings(), this.host.pagesCount()));
  readonly plan = computed<PlannedStamp[] | null>(() => planBates(this.settings(), this.pages()));
  /** The number on the page being looked at; null when it is outside the range. */
  readonly preview = computed<PlannedStamp | null>(() => {
    const current = this.host.currentPage();
    return (this.plan() ?? []).find(stamp => stamp.page === current) ?? null;
  });
  /** The first and the last text written, to show the range at a glance. */
  readonly sample = computed(() => {
    const plan = this.plan();
    if (!plan?.length) return null;
    const settings = this.settings();
    return {
      first: batesText(settings, settings.start),
      last: batesText(settings, settings.start + plan.length - 1),
      pages: plan.length,
    };
  });
  readonly canApply = computed(
    () => this.host.canEdit() && !!this.plan()?.length && !this.commit.working
  );

  patch(change: Partial<BatesSettings>): void {
    this.settings.update(current => ({ ...current, ...change }));
    this.commit.reset();
  }

  async apply(): Promise<NumberingResult> {
    const plan = this.plan();
    if (!this.canApply() || !plan?.length) return NumberingResult.Declined;
    const font = this.font();
    return this.commit.run(
      async (bytes, allowBreaking) =>
        writeStamps(bytes, plan, await this.fonts.load(font), allowBreaking, BATES_ARTIFACT),
      APPLIED_NOTICE
    );
  }
}

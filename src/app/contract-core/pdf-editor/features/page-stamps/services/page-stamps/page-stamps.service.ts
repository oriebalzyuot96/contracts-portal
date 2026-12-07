import { computed, inject, Injectable, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { FeaturePanel } from '../../../../enums/editor-port-feature-panel.enum';
import { SignatureBreakAnswer } from '../../../../enums/editor-port-signature-break-answer.enum';
import { breaksSignatures } from '../../../editor-port/save-error.util';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { FeaturePanelsService } from '../../../editor-port/feature-panels.service';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import type { PdfPageSize } from '../../../../types/pdf-feature-host.types';
import { DigitSystem } from '../../../../enums/page-stamps-digit-system.enum';
import { HeaderFooterSlot } from '../../../../enums/page-stamps-header-footer-slot.enum';
import { PageNumberFormat } from '../../../../enums/page-stamps-page-number-format.enum';
import { StampAnchor } from '../../../../enums/page-stamps-stamp-anchor.enum';
import { StampFont } from '../../../../enums/page-stamps-stamp-font.enum';
import { StampInk } from '../../../../enums/page-stamps-stamp-ink.enum';
import { StampTab } from '../../../../enums/page-stamps-stamp-tab.enum';
import { WatermarkKind } from '../../../../enums/page-stamps-watermark-kind.enum';
import { isConvertibleImage } from '../../image-raster.util';
import { STAMP_IMAGE_RASTERIZER } from '../../stamp-image-rasterizer.token';
import { readImageDimensions } from '../../image-size.util';
import { writeStamps } from '../../page-stamp-writer';
import type {
  HeaderFooterSettings,
  PageNumberSettings,
  PlannedStamp,
  SealSettings,
  StampContext,
  WatermarkSettings,
} from '../../../../types/page-stamps.types';
import { planCrossPageSeal } from '../../cross-page-seal.util';
import { DEFAULT_SEAL } from '../../../../constants/page-stamps-2.constants';
import { isRtlLanguage } from '../../../editor-port/event-loop.util';
import { planHeaderFooter, planPageNumbers, planWatermark } from '../../page-stamps.util';
import { StampFontsService } from '../stamp-fonts/stamp-fonts.service';
import { injectCrossPageSealOffered, injectWatermarkOffered } from '../../../../pdf-features';
import { STAMP_IMAGE_MAX_BYTES } from '../../../../constants/page-stamps-6.constants';

const FALLBACK_PAGE: PdfPageSize = { width: 595, height: 842 };
const APPLIED_NOTICE = 'PDF_EDITOR_STAMPS_APPLIED';

const DEFAULT_WATERMARK: WatermarkSettings = {
  kind: WatermarkKind.Text,
  text: '',
  image: null,
  opacity: 0.25,
  rotation: 45,
  anchor: StampAnchor.Center,
  fontSize: 64,
  imageScale: 0.5,
  ink: StampInk.Grey,
  range: '',
};
const EMPTY_SLOTS: HeaderFooterSettings['slots'] = {
  [HeaderFooterSlot.HeaderLeft]: '',
  [HeaderFooterSlot.HeaderCenter]: '',
  [HeaderFooterSlot.HeaderRight]: '',
  [HeaderFooterSlot.FooterLeft]: '',
  [HeaderFooterSlot.FooterCenter]: '',
  [HeaderFooterSlot.FooterRight]: '',
};
const DEFAULT_HEADER_FOOTER: HeaderFooterSettings = {
  slots: EMPTY_SLOTS,
  oddEven: false,
  evenSlots: EMPTY_SLOTS,
  rule: false,
  skipFirst: false,
  fontSize: 10,
  margin: 24,
  ink: StampInk.Black,
  range: '',
};
const DEFAULT_PAGE_NUMBERS: PageNumberSettings = {
  format: PageNumberFormat.NumberOfTotal,
  digits: DigitSystem.Latin,
  startAt: 1,
  skipFirst: false,
  anchor: StampAnchor.BottomCenter,
  fontSize: 10,
  margin: 24,
  ink: StampInk.Black,
  range: '',
};

/** The page stamps being set up in the panel, their preview, and writing them into the PDF. */
@Injectable()
export class PageStampsService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly fonts = inject(StampFontsService);
  private readonly translate = inject(TranslateService);
  private readonly panels = inject(FeaturePanelsService);
  private readonly rasterize = inject(STAMP_IMAGE_RASTERIZER);
  private readonly watermarkOffered = injectWatermarkOffered();
  readonly sealOffered = injectCrossPageSealOffered();

  readonly tab = signal<StampTab>(
    this.watermarkOffered ? StampTab.Watermark : StampTab.HeaderFooter
  );
  readonly font = signal<StampFont>(StampFont.PlexSansArabic);
  readonly watermark = signal<WatermarkSettings>(DEFAULT_WATERMARK);
  readonly headerFooter = signal<HeaderFooterSettings>({
    ...DEFAULT_HEADER_FOOTER,
    mirror: isRtlLanguage(this.host.lang()),
  });
  readonly pageNumbers = signal<PageNumberSettings>({
    ...DEFAULT_PAGE_NUMBERS,
    digits: this.host.lang().startsWith('ar') ? DigitSystem.ArabicIndic : DigitSystem.Latin,
    mirror: isRtlLanguage(this.host.lang()),
  });
  readonly status = signal<TaskStatus>(TaskStatus.Idle);
  /** Why the chosen picture was refused (a translation key). */
  readonly imageError = signal<string | null>(null);
  /** Asking before a change that cannot be taken back (no version history here). */
  readonly confirming = signal(false);
  /** The last apply failed because the library would not invalidate the file's signatures. */
  readonly signaturesKept = signal(false);

  private readonly pages = computed<PdfPageSize[]>(() =>
    Array.from(
      { length: this.host.pagesCount() },
      (_, index) => this.host.pageSize(index) ?? FALLBACK_PAGE
    )
  );
  readonly pageSize = computed<PdfPageSize>(
    () => this.pages()[this.host.currentPage()] ?? FALLBACK_PAGE
  );
  readonly range = computed(() => {
    switch (this.tab()) {
      case StampTab.Watermark:
        return this.watermark().range;
      case StampTab.HeaderFooter:
        return this.headerFooter().range;
      case StampTab.PageNumbers:
        return this.pageNumbers().range;
    }
  });
  /** Every stamp the current tab would write; null while its settings cannot be read. */
  readonly plan = computed<PlannedStamp[] | null>(() => {
    const pages = this.pages();
    switch (this.tab()) {
      case StampTab.Watermark:
        return this.planWatermarkOrSeal(pages);
      case StampTab.HeaderFooter:
        return planHeaderFooter(this.headerFooter(), pages, this.context());
      case StampTab.PageNumbers:
        return planPageNumbers(this.pageNumbers(), pages, this.context());
    }
  });
  readonly invalid = computed(() => this.plan() === null);
  /** The stamps on the page being looked at, for the live preview. */
  readonly preview = computed<PlannedStamp[]>(() => {
    const current = this.host.currentPage();
    return (this.plan() ?? []).filter(stamp => stamp.page === current);
  });
  /** The current page is outside the range, so the preview has nothing to show. */
  readonly previewOutOfRange = computed(() => !!this.plan()?.length && !this.preview().length);
  readonly canApply = computed(
    () => this.host.canEdit() && !!this.plan()?.length && this.status() !== TaskStatus.Working
  );

  /** The seal choices, with the edge following the interface language until it is set. */
  readonly seal = computed<SealSettings>(
    () => this.watermark().seal ?? { ...DEFAULT_SEAL, rtl: isRtlLanguage(this.host.lang()) }
  );

  private planWatermarkOrSeal(pages: PdfPageSize[]): PlannedStamp[] | null {
    const settings = this.watermark();
    const image = settings.image;
    if (this.sealOffered && settings.kind === WatermarkKind.Image && image && this.seal().enabled) {
      return planCrossPageSeal({ ...settings, seal: this.seal() }, image, pages);
    }
    return planWatermark(settings, pages);
  }

  patchSeal(change: Partial<SealSettings>): void {
    this.patchWatermark({ seal: { ...this.seal(), ...change } });
  }

  private context(): StampContext {
    const lang = this.host.lang();
    const locale = lang.startsWith('ar') ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB';
    return {
      fileName: this.host.fileName(),
      dateText: new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date()),
      pageWord: this.translate.instant('PDF_EDITOR_STAMPS_WORD_PAGE'),
      ofWord: this.translate.instant('PDF_EDITOR_STAMPS_WORD_OF'),
    };
  }

  patchWatermark(change: Partial<WatermarkSettings>): void {
    this.watermark.update(current => ({ ...current, ...change }));
    this.touched();
  }

  patchHeaderFooter(change: Partial<HeaderFooterSettings>): void {
    this.headerFooter.update(current => ({ ...current, ...change }));
    this.touched();
  }

  /** Opens the panel on one kind of stamp, as the toolbar's watermark and page items do. */
  open(tab: StampTab): void {
    this.selectTab(tab);
    this.panels.show(FeaturePanel.PageStamps);
  }

  /** Shows another kind of stamp; a message about the previous one (a refused picture, a failed apply) goes. */
  selectTab(tab: StampTab): void {
    if (tab === this.tab()) return;
    this.tab.set(tab);
    this.imageError.set(null);
    this.signaturesKept.set(false);
    this.touched();
  }

  /** Sets the text of one place; `even` names the even-page set when odd and even pages differ. */
  setSlot(slot: HeaderFooterSlot, text: string, even = false): void {
    const current = this.headerFooter();
    this.patchHeaderFooter(
      even
        ? { evenSlots: { ...current.evenSlots, [slot]: text } }
        : { slots: { ...current.slots, [slot]: text } }
    );
  }

  patchPageNumbers(change: Partial<PageNumberSettings>): void {
    this.pageNumbers.update(current => ({ ...current, ...change }));
    this.touched();
  }

  setRange(range: string): void {
    switch (this.tab()) {
      case StampTab.Watermark:
        return this.patchWatermark({ range });
      case StampTab.HeaderFooter:
        return this.patchHeaderFooter({ range });
      case StampTab.PageNumbers:
        return this.patchPageNumbers({ range });
    }
  }

  private touched(): void {
    this.confirming.set(false);
    if (this.status() !== TaskStatus.Working) this.status.set(TaskStatus.Idle);
  }

  /**
   * Takes a PNG or JPEG for the watermark as it is, and a WebP, SVG, GIF or BMP converted to PNG;
   * anything else, or a file too large, is refused.
   */
  async setImage(file: Blob): Promise<boolean> {
    this.imageError.set(null);
    if (file.size > STAMP_IMAGE_MAX_BYTES) {
      this.imageError.set('PDF_EDITOR_STAMPS_IMAGE_TOO_LARGE');
      return false;
    }
    let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer());
    if (!readImageDimensions(bytes) && isConvertibleImage(bytes)) {
      bytes = (await this.rasterize(bytes)) ?? bytes;
    }
    const found = readImageDimensions(bytes);
    if (!found || !found.width || !found.height) {
      this.imageError.set('PDF_EDITOR_STAMPS_IMAGE_TYPE');
      return false;
    }
    this.clearImage();
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: found.kind }));
    this.patchWatermark({ kind: WatermarkKind.Image, image: { bytes, url, ...found } });
    return true;
  }

  clearImage(): void {
    const url = this.watermark().image?.url;
    if (url) URL.revokeObjectURL(url);
    this.patchWatermark({ image: null });
  }

  /**
   * Writes the current tab's stamps into the document. With version history the editor keeps the
   * file as it was; without it the first call only asks, and the second one writes.
   */
  async apply(): Promise<boolean> {
    const plan = this.plan();
    if (!this.canApply() || !plan?.length) return false;
    if (!this.host.keepsHistory() && !this.confirming()) {
      this.confirming.set(true);
      return false;
    }
    this.confirming.set(false);
    this.signaturesKept.set(false);
    const answer = await this.host.confirmSignatureBreak();
    if (answer === SignatureBreakAnswer.Cancelled) return false;
    this.status.set(TaskStatus.Working);
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const needsFont = plan.some(stamp => stamp.text);
      const fontBytes = needsFont ? await this.fonts.load(this.font()) : new Uint8Array(0);
      const stamped = await writeStamps(
        bytes,
        plan,
        fontBytes,
        answer === SignatureBreakAnswer.Agreed
      );
      if (!(await this.host.replaceDocument(stamped, APPLIED_NOTICE))) throw new Error('Refused');
      this.status.set(TaskStatus.Done);
      return true;
    } catch (error) {
      this.signaturesKept.set(breaksSignatures(error));
      this.status.set(TaskStatus.Failed);
      return false;
    }
  }
}

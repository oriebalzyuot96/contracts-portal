import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { FeatureSelectComponent } from '../../../editor-port/components/feature-select/feature-select.component';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { isRtlLanguage } from '../../../editor-port/event-loop.util';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { featureOptions } from '../../../editor-port/feature-select.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { injectWatermarkOffered } from '../../../../pdf-features';
import { DigitSystem } from '../../../../enums/page-stamps-digit-system.enum';
import { HeaderFooterSlot } from '../../../../enums/page-stamps-header-footer-slot.enum';
import { PageNumberFormat } from '../../../../enums/page-stamps-page-number-format.enum';
import { StampDirectionComponent } from '../stamp-direction/stamp-direction.component';
import { SealOptionsComponent } from '../seal-options/seal-options.component';
import { StampAnchor } from '../../../../enums/page-stamps-stamp-anchor.enum';
import { StampFont } from '../../../../enums/page-stamps-stamp-font.enum';
import { StampInk } from '../../../../enums/page-stamps-stamp-ink.enum';
import { StampTab } from '../../../../enums/page-stamps-stamp-tab.enum';
import { StampToken } from '../../../../enums/page-stamps-stamp-token.enum';
import { WatermarkKind } from '../../../../enums/page-stamps-watermark-kind.enum';
import { WatermarkPreset } from '../../../../enums/page-stamps-watermark-preset.enum';
import { PageStampsService } from '../../services/page-stamps/page-stamps.service';
import { StampPreviewComponent } from '../stamp-preview/stamp-preview.component';

const OPACITY_STEP = 5;

function pick<T extends string>(values: readonly T[], value: string): T | undefined {
  return values.find(item => item === value);
}

/**
 * Watermark, header and footer, and page numbers for the open PDF: set one up, watch it on the
 * current page, and write it into the file as real text (Arabic shaped and right to left).
 */
@Component({
  selector: 'dc-pdf-page-stamps-panel',
  imports: [
    TranslatePipe,
    MatIconModule,
    StampPreviewComponent,
    FeatureSelectComponent,
    SealOptionsComponent,
    StampDirectionComponent,
  ],
  templateUrl: './page-stamps-panel.component.html',
  styleUrl: './page-stamps-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageStampsPanelComponent extends FeatureDialog {
  protected readonly service = inject(PageStampsService);
  protected readonly host = inject(PDF_FEATURE_HOST);
  private readonly translate = inject(TranslateService);
  private readonly watermarkOffered = injectWatermarkOffered();

  protected readonly Tab = StampTab;
  protected readonly Kind = WatermarkKind;
  protected readonly Status = TaskStatus;
  protected readonly tabs: readonly StampTab[] = [
    StampTab.Watermark,
    StampTab.HeaderFooter,
    StampTab.PageNumbers,
  ].filter(tab => tab !== StampTab.Watermark || this.watermarkOffered);
  protected readonly tabKeys: Record<StampTab, string> = {
    [StampTab.Watermark]: 'PDF_EDITOR_STAMPS_TAB_WATERMARK',
    [StampTab.HeaderFooter]: 'PDF_EDITOR_STAMPS_TAB_HEADER_FOOTER',
    [StampTab.PageNumbers]: 'PDF_EDITOR_STAMPS_TAB_PAGE_NUMBERS',
  };
  protected readonly kinds: readonly WatermarkKind[] = [WatermarkKind.Text, WatermarkKind.Image];
  protected readonly kindKeys: Record<WatermarkKind, string> = {
    [WatermarkKind.Text]: 'PDF_EDITOR_STAMPS_KIND_TEXT',
    [WatermarkKind.Image]: 'PDF_EDITOR_STAMPS_KIND_IMAGE',
  };
  protected readonly anchors: readonly StampAnchor[] = [
    StampAnchor.TopLeft,
    StampAnchor.TopCenter,
    StampAnchor.TopRight,
    StampAnchor.MiddleLeft,
    StampAnchor.Center,
    StampAnchor.MiddleRight,
    StampAnchor.BottomLeft,
    StampAnchor.BottomCenter,
    StampAnchor.BottomRight,
  ];
  protected readonly edgeAnchors: readonly StampAnchor[] = [
    StampAnchor.TopLeft,
    StampAnchor.TopCenter,
    StampAnchor.TopRight,
    StampAnchor.BottomLeft,
    StampAnchor.BottomCenter,
    StampAnchor.BottomRight,
  ];
  protected readonly anchorKeys: Record<StampAnchor, string> = {
    [StampAnchor.TopLeft]: 'PDF_EDITOR_STAMPS_ANCHOR_TOP_LEFT',
    [StampAnchor.TopCenter]: 'PDF_EDITOR_STAMPS_ANCHOR_TOP_CENTER',
    [StampAnchor.TopRight]: 'PDF_EDITOR_STAMPS_ANCHOR_TOP_RIGHT',
    [StampAnchor.MiddleLeft]: 'PDF_EDITOR_STAMPS_ANCHOR_MIDDLE_LEFT',
    [StampAnchor.Center]: 'PDF_EDITOR_STAMPS_ANCHOR_CENTER',
    [StampAnchor.MiddleRight]: 'PDF_EDITOR_STAMPS_ANCHOR_MIDDLE_RIGHT',
    [StampAnchor.BottomLeft]: 'PDF_EDITOR_STAMPS_ANCHOR_BOTTOM_LEFT',
    [StampAnchor.BottomCenter]: 'PDF_EDITOR_STAMPS_ANCHOR_BOTTOM_CENTER',
    [StampAnchor.BottomRight]: 'PDF_EDITOR_STAMPS_ANCHOR_BOTTOM_RIGHT',
  };
  protected readonly slots: readonly HeaderFooterSlot[] = [
    HeaderFooterSlot.HeaderLeft,
    HeaderFooterSlot.HeaderCenter,
    HeaderFooterSlot.HeaderRight,
    HeaderFooterSlot.FooterLeft,
    HeaderFooterSlot.FooterCenter,
    HeaderFooterSlot.FooterRight,
  ];
  protected readonly slotKeys: Record<HeaderFooterSlot, string> = {
    [HeaderFooterSlot.HeaderLeft]: 'PDF_EDITOR_STAMPS_SLOT_HEADER_LEFT',
    [HeaderFooterSlot.HeaderCenter]: 'PDF_EDITOR_STAMPS_SLOT_HEADER_CENTER',
    [HeaderFooterSlot.HeaderRight]: 'PDF_EDITOR_STAMPS_SLOT_HEADER_RIGHT',
    [HeaderFooterSlot.FooterLeft]: 'PDF_EDITOR_STAMPS_SLOT_FOOTER_LEFT',
    [HeaderFooterSlot.FooterCenter]: 'PDF_EDITOR_STAMPS_SLOT_FOOTER_CENTER',
    [HeaderFooterSlot.FooterRight]: 'PDF_EDITOR_STAMPS_SLOT_FOOTER_RIGHT',
  };
  protected readonly tokens: readonly StampToken[] = [
    StampToken.Date,
    StampToken.FileName,
    StampToken.Page,
    StampToken.Pages,
  ];
  protected readonly tokenKeys: Record<StampToken, string> = {
    [StampToken.Date]: 'PDF_EDITOR_STAMPS_TOKEN_DATE',
    [StampToken.FileName]: 'PDF_EDITOR_STAMPS_TOKEN_FILE',
    [StampToken.Page]: 'PDF_EDITOR_STAMPS_TOKEN_PAGE',
    [StampToken.Pages]: 'PDF_EDITOR_STAMPS_TOKEN_PAGES',
  };
  protected readonly formats: readonly PageNumberFormat[] = [
    PageNumberFormat.Number,
    PageNumberFormat.NumberOfTotal,
    PageNumberFormat.PageNumber,
    PageNumberFormat.PageNumberOfTotal,
    PageNumberFormat.Dashed,
  ];
  protected readonly formatKeys: Record<PageNumberFormat, string> = {
    [PageNumberFormat.Number]: 'PDF_EDITOR_STAMPS_FORMAT_NUMBER',
    [PageNumberFormat.NumberOfTotal]: 'PDF_EDITOR_STAMPS_FORMAT_NUMBER_OF_TOTAL',
    [PageNumberFormat.PageNumber]: 'PDF_EDITOR_STAMPS_FORMAT_PAGE_NUMBER',
    [PageNumberFormat.PageNumberOfTotal]: 'PDF_EDITOR_STAMPS_FORMAT_PAGE_NUMBER_OF_TOTAL',
    [PageNumberFormat.Dashed]: 'PDF_EDITOR_STAMPS_FORMAT_DASHED',
  };
  protected readonly digitSystems: readonly DigitSystem[] = [
    DigitSystem.Latin,
    DigitSystem.ArabicIndic,
  ];
  protected readonly digitKeys: Record<DigitSystem, string> = {
    [DigitSystem.Latin]: 'PDF_EDITOR_STAMPS_DIGITS_LATIN',
    [DigitSystem.ArabicIndic]: 'PDF_EDITOR_STAMPS_DIGITS_ARABIC',
  };
  protected readonly inks: readonly StampInk[] = Object.values(StampInk);
  protected readonly inkKeys: Record<StampInk, string> = {
    [StampInk.Grey]: 'PDF_EDITOR_STAMPS_INK_GREY',
    [StampInk.Slate]: 'PDF_EDITOR_STAMPS_INK_SLATE',
    [StampInk.Black]: 'PDF_EDITOR_STAMPS_INK_BLACK',
    [StampInk.Red]: 'PDF_EDITOR_STAMPS_INK_RED',
    [StampInk.Blue]: 'PDF_EDITOR_STAMPS_INK_BLUE',
    [StampInk.Indigo]: 'PDF_EDITOR_STAMPS_INK_INDIGO',
    [StampInk.Green]: 'PDF_EDITOR_STAMPS_INK_GREEN',
    [StampInk.Amber]: 'PDF_EDITOR_STAMPS_INK_AMBER',
  };
  protected readonly presets: readonly WatermarkPreset[] = Object.values(WatermarkPreset);
  /** Pictures the watermark takes; all but PNG and JPEG are converted to PNG. */
  protected readonly imageTypes =
    'image/png,image/jpeg,image/webp,image/svg+xml,image/gif,image/bmp';
  protected readonly fonts: readonly StampFont[] = [StampFont.PlexSansArabic, StampFont.Amiri];
  protected readonly fontKeys: Record<StampFont, string> = {
    [StampFont.PlexSansArabic]: 'PDF_EDITOR_STAMPS_FONT_PLEX',
    [StampFont.Amiri]: 'PDF_EDITOR_STAMPS_FONT_AMIRI',
  };
  protected readonly formatOptions = featureOptions(this.formats, this.formatKeys);
  protected readonly digitOptions = featureOptions(this.digitSystems, this.digitKeys);
  protected readonly inkOptions = featureOptions(this.inks, this.inkKeys);
  protected readonly fontOptions = featureOptions(this.fonts, this.fontKeys);

  /** The header or footer place the placeholder buttons add to: the last one typed in. */
  protected readonly activeSlot = signal<HeaderFooterSlot>(HeaderFooterSlot.FooterCenter);
  /** Whether that place is in the even-page set. */
  protected readonly activeEven = signal(false);

  protected usePreset(preset: WatermarkPreset): void {
    this.service.patchWatermark({ kind: WatermarkKind.Text, text: this.translate.instant(preset) });
  }

  protected focusSlot(slot: HeaderFooterSlot, even: boolean): void {
    this.activeSlot.set(slot);
    this.activeEven.set(even);
  }

  protected onOddEven(event: Event): void {
    const oddEven = (event.target as HTMLInputElement).checked;
    this.service.patchHeaderFooter({ oddEven });
    if (!oddEven) this.activeEven.set(false);
  }

  protected onRule(event: Event): void {
    this.service.patchHeaderFooter({ rule: (event.target as HTMLInputElement).checked });
  }

  protected onSkipFirst(event: Event): void {
    const skipFirst = (event.target as HTMLInputElement).checked;
    if (this.service.tab() === StampTab.HeaderFooter) this.service.patchHeaderFooter({ skipFirst });
    else this.service.patchPageNumbers({ skipFirst });
  }

  protected skipFirst(): boolean {
    return this.service.tab() === StampTab.HeaderFooter
      ? this.service.headerFooter().skipFirst
      : this.service.pageNumbers().skipFirst;
  }

  protected opacityPercent(): number {
    return Math.round(this.service.watermark().opacity * 100);
  }

  protected currentAnchor(): StampAnchor {
    return this.service.tab() === StampTab.Watermark
      ? this.service.watermark().anchor
      : this.service.pageNumbers().anchor;
  }

  protected currentInk(): StampInk {
    switch (this.service.tab()) {
      case StampTab.Watermark:
        return this.service.watermark().ink;
      case StampTab.HeaderFooter:
        return this.service.headerFooter().ink;
      case StampTab.PageNumbers:
        return this.service.pageNumbers().ink;
    }
  }

  protected currentFontSize(): number {
    return this.service.tab() === StampTab.HeaderFooter
      ? this.service.headerFooter().fontSize
      : this.service.pageNumbers().fontSize;
  }

  protected onFontSize(event: Event): void {
    const fontSize = this.clampedSize(event, 6, 6, 48);
    if (this.service.tab() === StampTab.HeaderFooter) this.service.patchHeaderFooter({ fontSize });
    else this.service.patchPageNumbers({ fontSize });
  }

  protected onTabKey(event: KeyboardEvent, tab: StampTab): void {
    const forward = isRtlLanguage(this.host.lang()) ? 'ArrowLeft' : 'ArrowRight';
    const backward = forward === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
    const index = this.tabs.indexOf(tab);
    let next = -1;
    if (event.key === forward) next = (index + 1) % this.tabs.length;
    else if (event.key === backward) next = (index + this.tabs.length - 1) % this.tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = this.tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    this.service.selectTab(this.tabs[next]);
    const list = (event.currentTarget as HTMLElement).parentElement;
    list?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected number(event: Event, fallback: number): number {
    const raw = this.value(event).trim();
    const parsed = raw === '' ? Number.NaN : Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  protected onStartAt(event: Event): void {
    this.service.patchPageNumbers({ startAt: Math.max(0, Math.round(this.number(event, 1))) });
  }

  protected syncStartAt(event: Event): void {
    (event.target as HTMLInputElement).value = String(this.service.pageNumbers().startAt);
  }

  protected onWatermarkSize(event: Event): void {
    this.service.patchWatermark({ fontSize: this.clampedSize(event, this.service.watermark().fontSize, 6, 200) });
  }

  private clampedSize(event: Event, fallback: number, min: number, max: number): number {
    const size = Math.min(max, Math.max(min, Math.round(this.number(event, fallback))));
    (event.target as HTMLInputElement).value = String(size);
    return size;
  }

  protected onKind(event: Event): void {
    const kind = pick(this.kinds, this.value(event));
    if (kind) this.service.patchWatermark({ kind });
  }

  protected onOpacity(event: Event): void {
    const percent = Math.min(100, Math.max(OPACITY_STEP, this.number(event, 25)));
    this.service.patchWatermark({ opacity: percent / 100 });
  }

  protected onAnchor(event: Event): void {
    const anchor = pick(this.anchors, this.value(event));
    if (!anchor) return;
    if (this.service.tab() === StampTab.Watermark) this.service.patchWatermark({ anchor });
    else this.service.patchPageNumbers({ anchor });
  }

  protected onInk(choice: string): void {
    const ink = pick(this.inks, choice);
    if (!ink) return;
    switch (this.service.tab()) {
      case StampTab.Watermark:
        return this.service.patchWatermark({ ink });
      case StampTab.HeaderFooter:
        return this.service.patchHeaderFooter({ ink });
      case StampTab.PageNumbers:
        return this.service.patchPageNumbers({ ink });
    }
  }

  protected onFont(choice: string): void {
    const font = pick(this.fonts, choice);
    if (font) this.service.font.set(font);
  }

  protected onFormat(choice: string): void {
    const format = pick(this.formats, choice);
    if (format) this.service.patchPageNumbers({ format });
  }

  protected onDigits(choice: string): void {
    const digits = pick(this.digitSystems, choice);
    if (digits) this.service.patchPageNumbers({ digits });
  }

  protected onImage(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.service.setImage(file);
  }

  protected insertToken(token: StampToken): void {
    const slot = this.activeSlot();
    const even = this.activeEven() && this.service.headerFooter().oddEven;
    const settings = this.service.headerFooter();
    const current = (even ? settings.evenSlots : settings.slots)[slot];
    this.service.setSlot(slot, current ? `${current} ${token}` : token, even);
  }

  protected apply(): void {
    void this.service.apply().then(done => {
      if (done) this.close();
    });
  }
}

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { DigitSystem } from '../../../../enums/page-stamps-digit-system.enum';
import { StampAlign, StampBaseline } from '../../../../enums/page-stamps-stamp-align.enum';
import { StampAnchor } from '../../../../enums/page-stamps-stamp-anchor.enum';
import { StampFont } from '../../../../enums/page-stamps-stamp-font.enum';
import { StampInk } from '../../../../enums/page-stamps-stamp-ink.enum';
import { inkCss } from '../../../page-stamps/page-stamps.util';
import { BATES_LIMITS } from '../../../../constants/page-numbering.constants';
import { BatesIssue } from '../../../../enums/page-numbering-bates-issue.enum';
import type { BatesSettings } from '../../../../types/page-numbering.types';
import { BatesService } from '../../services/bates/bates.service';
import { NumberingCommitService } from '../../services/numbering-commit/numbering-commit.service';
import { parseWholeNumber } from '../../whole-number.util';
import type { NumberField } from '../../../../types/page-numbering-number-field.types';
import type { TextField } from '../../../../types/page-numbering-text-field.types';

const ALIGN_PERCENT: Readonly<Record<StampAlign, number>> = {
  [StampAlign.Left]: 0,
  [StampAlign.Center]: 50,
  [StampAlign.Right]: 100,
};
const BASELINE_PERCENT: Readonly<Record<StampBaseline, number>> = {
  [StampBaseline.Top]: 0,
  [StampBaseline.Middle]: 50,
  [StampBaseline.Bottom]: 100,
};
const FONT_FAMILIES: Readonly<Record<StampFont, string>> = {
  [StampFont.PlexSansArabic]: "'IBM Plex Sans Arabic', 'Segoe UI', sans-serif",
  [StampFont.Amiri]: "'Amiri', 'Times New Roman', serif",
};

/**
 * Bates numbering: a running number such as AZM-000123 on every page or a range of pages, with its
 * position, size, colour and digits, and a preview on the page being looked at.
 */
@Component({
  selector: 'dc-pdf-bates-tab',
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './bates-tab.component.html',
  styleUrl: './bates-tab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BatesTabComponent {
  protected readonly service = inject(BatesService);
  protected readonly commit = inject(NumberingCommitService);
  private readonly host = inject(PDF_FEATURE_HOST);

  protected readonly limits = BATES_LIMITS;
  protected readonly Issue = BatesIssue;
  protected readonly anchors: readonly StampAnchor[] = Object.values(StampAnchor);
  protected readonly anchorKeys: Readonly<Record<StampAnchor, string>> = {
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
  protected readonly digitSystems: readonly DigitSystem[] = [
    DigitSystem.Latin,
    DigitSystem.ArabicIndic,
  ];
  protected readonly digitKeys: Readonly<Record<DigitSystem, string>> = {
    [DigitSystem.Latin]: 'PDF_EDITOR_STAMPS_DIGITS_LATIN',
    [DigitSystem.ArabicIndic]: 'PDF_EDITOR_STAMPS_DIGITS_ARABIC',
  };
  protected readonly inks: readonly StampInk[] = Object.values(StampInk);
  protected readonly inkKeys: Readonly<Record<StampInk, string>> = {
    [StampInk.Grey]: 'PDF_EDITOR_STAMPS_INK_GREY',
    [StampInk.Slate]: 'PDF_EDITOR_STAMPS_INK_SLATE',
    [StampInk.Black]: 'PDF_EDITOR_STAMPS_INK_BLACK',
    [StampInk.Red]: 'PDF_EDITOR_STAMPS_INK_RED',
    [StampInk.Blue]: 'PDF_EDITOR_STAMPS_INK_BLUE',
    [StampInk.Indigo]: 'PDF_EDITOR_STAMPS_INK_INDIGO',
    [StampInk.Green]: 'PDF_EDITOR_STAMPS_INK_GREEN',
    [StampInk.Amber]: 'PDF_EDITOR_STAMPS_INK_AMBER',
  };
  protected readonly fonts: readonly StampFont[] = Object.values(StampFont);
  protected readonly fontKeys: Readonly<Record<StampFont, string>> = {
    [StampFont.PlexSansArabic]: 'PDF_EDITOR_STAMPS_FONT_PLEX',
    [StampFont.Amiri]: 'PDF_EDITOR_STAMPS_FONT_AMIRI',
  };
  private readonly issueKeys: Readonly<Record<BatesIssue, string>> = {
    [BatesIssue.Start]: 'PDF_EDITOR_BATES_ISSUE_START',
    [BatesIssue.Width]: 'PDF_EDITOR_BATES_ISSUE_WIDTH',
    [BatesIssue.FontSize]: 'PDF_EDITOR_BATES_ISSUE_FONT_SIZE',
    [BatesIssue.Margin]: 'PDF_EDITOR_BATES_ISSUE_MARGIN',
    [BatesIssue.Affix]: 'PDF_EDITOR_BATES_ISSUE_AFFIX',
    [BatesIssue.Range]: 'PDF_EDITOR_STAMPS_RANGE_INVALID',
    [BatesIssue.NoPages]: 'PDF_EDITOR_BATES_ISSUE_NO_PAGES',
  };

  /** What is typed in the number boxes, kept as typed so an unfinished entry is not rewritten. */
  protected readonly typed = signal<Readonly<Record<NumberField, string>>>({
    start: String(this.service.settings().start),
    width: String(this.service.settings().width),
    margin: String(this.service.settings().margin),
    fontSize: String(this.service.settings().fontSize),
  });

  protected readonly issueKey = computed(() => {
    const issue = this.service.issue();
    return issue ? this.issueKeys[issue] : null;
  });
  protected readonly total = this.host.pagesCount;
  protected readonly ratio = computed(() => {
    const { width, height } = this.service.pageSize();
    return `${width} / ${height}`;
  });
  protected readonly ink = computed(() => inkCss(this.service.settings().ink));
  protected readonly fontFamily = computed(() => FONT_FAMILIES[this.service.font()]);
  protected readonly pageImage = computed(() => {
    this.host.viewRevision();
    const canvas = this.host.pageElement(this.host.currentPage())?.querySelector('canvas');
    if (!canvas?.width || !canvas.height) return null;
    try {
      return canvas.toDataURL('image/jpeg', 0.7) || null;
    } catch {
      return null;
    }
  });
  protected readonly stampStyle = computed((): Record<string, string> => {
    const stamp = this.service.preview();
    const page = this.service.pageSize();
    if (!stamp) return {};
    const along = ALIGN_PERCENT[stamp.align];
    const across = BASELINE_PERCENT[stamp.baseline];
    return {
      left: `${(stamp.x / page.width) * 100}%`,
      top: `${(stamp.y / page.height) * 100}%`,
      transform: `translate(${-along}%, ${-across}%)`,
      'font-size': `${(stamp.size / page.width) * 100}cqw`,
    };
  });

  protected valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected setText(field: TextField, event: Event): void {
    this.service.patch({ [field]: this.valueOf(event) } as Partial<BatesSettings>);
  }

  protected setNumber(field: NumberField, event: Event): void {
    const text = this.valueOf(event);
    this.typed.update(current => ({ ...current, [field]: text }));
    this.service.patch({ [field]: parseWholeNumber(text) ?? Number.NaN } as Partial<BatesSettings>);
  }

  protected setInk(event: Event): void {
    const ink = this.inks.find(item => item === this.valueOf(event));
    if (ink) this.service.patch({ ink });
  }

  protected setFont(event: Event): void {
    const font = this.fonts.find(item => item === this.valueOf(event));
    if (font) this.service.font.set(font);
  }

  protected apply(): void {
    void this.service.apply();
  }
}

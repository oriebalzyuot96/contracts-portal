import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { StampAlign, StampBaseline } from '../../../../enums/page-stamps-stamp-align.enum';
import { StampFont } from '../../../../enums/page-stamps-stamp-font.enum';
import type { PlannedStamp, SealStrip } from '../../../../types/page-stamps.types';
import { inkCss } from '../../page-stamps.util';
import { PageStampsService } from '../../services/page-stamps/page-stamps.service';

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
 * The page being looked at, drawn as a sheet of paper with the stamps where they will be written.
 * It follows every change in the panel. The sheet is paper, so it reads left to right in any
 * interface language; each stamp's own text takes its direction from its script.
 */
@Component({
  selector: 'dc-pdf-stamp-preview',
  imports: [TranslatePipe],
  templateUrl: './stamp-preview.component.html',
  styleUrl: './stamp-preview.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StampPreviewComponent {
  protected readonly service = inject(PageStampsService);
  protected readonly host = inject(PDF_FEATURE_HOST);

  /**
   * The page as the editor drew it, under the stamps, so they are placed against the real content.
   * Null while the page is not drawn (far from view), which leaves the blank sheet.
   */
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

  protected readonly ratio = computed(() => {
    const { width, height } = this.service.pageSize();
    return `${width} / ${height}`;
  });

  protected stripStyle(strip: SealStrip, opacity: number): Record<string, string> {
    const page = this.service.pageSize();
    return {
      left: `${(strip.left / page.width) * 100}%`,
      top: `${(strip.top / page.height) * 100}%`,
      width: `${(strip.width / page.width) * 100}%`,
      height: `${(strip.height / page.height) * 100}%`,
      opacity: `${opacity}`,
    };
  }

  protected stripImageStyle(strip: SealStrip): Record<string, string> {
    return {
      left: `${((strip.imageLeft - strip.left) / strip.width) * 100}%`,
      top: '0',
      width: `${(strip.imageWidth / strip.width) * 100}%`,
      height: '100%',
    };
  }

  protected styleOf(stamp: PlannedStamp): Record<string, string> {
    const page = this.service.pageSize();
    const along = ALIGN_PERCENT[stamp.align];
    const across = BASELINE_PERCENT[stamp.baseline];
    const style: Record<string, string> = {
      left: `${(stamp.x / page.width) * 100}%`,
      top: `${(stamp.y / page.height) * 100}%`,
      transform: `translate(${-along}%, ${-across}%) rotate(${-stamp.rotation}deg)`,
      'transform-origin': `${along}% ${across}%`,
      opacity: `${stamp.opacity}`,
    };
    if (stamp.image) {
      style['width'] = `${(stamp.size / page.width) * 100}%`;
    } else if (stamp.rule) {
      style['width'] = `${(stamp.rule / page.width) * 100}%`;
      style['height'] = `max(1px, ${(stamp.size / page.width) * 100}cqw)`;
      style['background'] = inkCss(stamp.ink);
    } else {
      style['color'] = inkCss(stamp.ink);
      style['font-family'] = FONT_FAMILIES[this.service.font()];
      style['font-size'] = `${(stamp.size / page.width) * 100}cqw`;
      if (stamp.maxWidth) {
        style['max-width'] = `${(stamp.maxWidth / page.width) * 100}%`;
        style['overflow'] = 'hidden';
        style['text-overflow'] = 'ellipsis';
      }
    }
    return style;
  }
}

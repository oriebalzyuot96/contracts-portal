import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PageNumberPreset } from '../../../../enums/page-stamps-page-number-preset.enum';
import { StampTab } from '../../../../enums/page-stamps-stamp-tab.enum';
import { pageNumberPreset } from '../../page-number-presets.util';
import { PageStampsService } from '../../services/page-stamps/page-stamps.service';

const PRESET_KEYS: Record<PageNumberPreset, string> = {
  [PageNumberPreset.English]: 'PDF_EDITOR_STAMPS_PRESET_PAGE_EN',
  [PageNumberPreset.Arabic]: 'PDF_EDITOR_STAMPS_PRESET_PAGE_AR',
};

/**
 * The right-to-left choices of header, footer and page numbers: the "Page X of Y" presets (page
 * numbers only) and the switch that mirrors left and right places.
 */
@Component({
  selector: 'dc-pdf-stamp-direction',
  imports: [TranslatePipe],
  templateUrl: './stamp-direction.component.html',
  styleUrl: './stamp-direction.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StampDirectionComponent {
  protected readonly service = inject(PageStampsService);
  readonly tab = input.required<StampTab>();
  protected readonly presets = Object.values(PageNumberPreset);
  protected readonly presetKeys = PRESET_KEYS;
  protected readonly Tab = StampTab;

  protected mirrored(): boolean {
    return !!(this.tab() === StampTab.HeaderFooter
      ? this.service.headerFooter().mirror
      : this.service.pageNumbers().mirror);
  }

  protected usePreset(preset: PageNumberPreset): void {
    this.service.patchPageNumbers(pageNumberPreset(preset));
  }

  protected onMirror(event: Event): void {
    const mirror = (event.target as HTMLInputElement).checked;
    if (this.tab() === StampTab.HeaderFooter) this.service.patchHeaderFooter({ mirror });
    else this.service.patchPageNumbers({ mirror });
  }
}

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SealPages } from '../../../../enums/page-stamps-seal-pages.enum';
import { PageStampsService } from '../../services/page-stamps/page-stamps.service';

const PAGE_CHOICES: readonly SealPages[] = [SealPages.All, SealPages.Odd, SealPages.Even];
const PAGE_KEYS: Record<SealPages, string> = {
  [SealPages.All]: 'PDF_EDITOR_SEAL_PAGES_ALL',
  [SealPages.Odd]: 'PDF_EDITOR_SEAL_PAGES_ODD',
  [SealPages.Even]: 'PDF_EDITOR_SEAL_PAGES_EVEN',
};

const inputOf = (event: Event): HTMLInputElement => event.target as HTMLInputElement;

/** The seal-across-pages choices of the page stamps panel: the picture cut into one strip per page edge. */
@Component({
  selector: 'dc-pdf-seal-options',
  imports: [TranslatePipe],
  templateUrl: './seal-options.component.html',
  styleUrl: './seal-options.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SealOptionsComponent {
  protected readonly service = inject(PageStampsService);
  protected readonly pageChoices = PAGE_CHOICES;
  protected readonly pageKeys = PAGE_KEYS;

  protected onEnabled(event: Event): void {
    this.service.patchSeal({ enabled: inputOf(event).checked });
  }

  protected onRtl(event: Event): void {
    this.service.patchSeal({ rtl: inputOf(event).checked });
  }

  protected onWidth(event: Event): void {
    const width = Number(inputOf(event).value);
    this.service.patchSeal({ width: Math.min(600, Math.max(20, Number.isFinite(width) ? width : 120)) });
  }

  protected onHeight(event: Event): void {
    const height = Number(inputOf(event).value);
    this.service.patchSeal({
      centerY: Math.min(1, Math.max(0, (Number.isFinite(height) ? height : 50) / 100)),
    });
  }

  protected onPages(event: Event): void {
    const pages = PAGE_CHOICES.find(choice => choice === inputOf(event).value);
    if (pages) this.service.patchSeal({ pages });
  }
}

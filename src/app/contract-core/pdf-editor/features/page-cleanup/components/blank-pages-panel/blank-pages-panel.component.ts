import { PdfPagesPipe } from '../../../../shared/helper/pdf-pages.pipe';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { pluralKey } from '../../../accessibility-check/a11y-plural.util';
import { FeatureSelectComponent } from '../../../editor-port/components/feature-select/feature-select.component';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import type { FeatureSelectOption } from '../../../../types/editor-port-feature-select.types';
import { BlankScanStatus } from '../../../../enums/page-cleanup-blank-scan-status.enum';
import { BlankPagesService } from '../../services/blank-pages.service';
import { BLANK_TOLERANCES } from '../../../../constants/page-cleanup-7.constants';
import { PageThumbComponent } from '../page-thumb/page-thumb.component';

const TOLERANCE_KEYS: Readonly<Record<number, string>> = {
  0: 'PDF_EDITOR_BLANK_TOLERANCE_STRICT',
  0.05: 'PDF_EDITOR_BLANK_TOLERANCE_NORMAL',
  0.5: 'PDF_EDITOR_BLANK_TOLERANCE_LOOSE',
  2: 'PDF_EDITOR_BLANK_TOLERANCE_LOOSER',
};

/**
 * Finds pages with nothing on them and lists them with a picture and a tick each; the ticked
 * ones are removed together, as one change that can be undone.
 */
@Component({
  selector: 'dc-pdf-blank-pages-panel',
  imports: [PdfPagesPipe, TranslatePipe, MatIconModule, FeatureSelectComponent, PageThumbComponent],
  templateUrl: './blank-pages-panel.component.html',
  styleUrl: './blank-pages-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BlankPagesPanelComponent extends FeatureDialog {
  protected readonly service = inject(BlankPagesService);
  protected readonly Status = BlankScanStatus;
  protected readonly toleranceOptions: readonly FeatureSelectOption[] = BLANK_TOLERANCES.map(
    value => ({ value, key: TOLERANCE_KEYS[value] })
  );
  protected readonly percent = computed(() => Math.round(this.service.progress() * 100));
  private readonly translate = inject(TranslateService);

  constructor() {
    super();
    inject(DestroyRef).onDestroy(() => this.service.cancel());
    void this.service.start();
  }

  protected foundKey(): string {
    const lang = this.translate.currentLang || this.translate.defaultLang || 'en';
    return pluralKey('PDF_EDITOR_BLANK_FOUND_', this.service.candidates().length, lang);
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  protected onTolerance(choice: string): void {
    const tolerance = BLANK_TOLERANCES.find(value => value === Number(choice));
    if (tolerance !== undefined) this.service.setOptions({ tolerance });
  }

  protected remove(): void {
    void this.service.remove();
  }
}

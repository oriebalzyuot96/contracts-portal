import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { RotateScope } from '../../../../enums/rotate-scope.enum';
import { FeatureSelectComponent } from '../../../editor-port/components/feature-select/feature-select.component';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import type { FeatureSelectOption } from '../../../../types/editor-port-feature-select.types';
import { LENGTH_UNITS } from '../../../../constants/page-cleanup-5.constants';
import { CropPagesService } from '../../services/crop-pages.service';
import { CROP_SIDES } from '../../../../constants/page-cleanup-8.constants';
import { type CropSide } from '../../../../types/page-cleanup-crop-side.types';
import { PageScopeComponent } from '../page-scope/page-scope.component';
import { PageThumbComponent } from '../page-thumb/page-thumb.component';
import { UNIT_KEYS, UNIT_STEPS } from '../../../../constants/page-cleanup.constants';

/**
 * Crops the margins of pages: top, right, bottom and left in millimetres, points or inches, with
 * the cut shown over the current page, for that page, a range or every page. Auto-crop finds the
 * margins of white around the content.
 */
@Component({
  selector: 'dc-pdf-crop-pages-panel',
  imports: [
    TranslatePipe,
    MatIconModule,
    FeatureSelectComponent,
    PageScopeComponent,
    PageThumbComponent,
  ],
  templateUrl: './crop-pages-panel.component.html',
  styleUrl: './crop-pages-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropPagesPanelComponent extends FeatureDialog {
  protected readonly service = inject(CropPagesService);
  protected readonly sides = CROP_SIDES;
  protected readonly sideKeys: Readonly<Record<CropSide, string>> = {
    top: 'PDF_EDITOR_CROP_TOP',
    right: 'PDF_EDITOR_CROP_RIGHT',
    bottom: 'PDF_EDITOR_CROP_BOTTOM',
    left: 'PDF_EDITOR_CROP_LEFT',
  };
  protected readonly unitOptions: readonly FeatureSelectOption[] = LENGTH_UNITS.map(unit => ({
    value: unit,
    key: UNIT_KEYS[unit],
  }));
  protected readonly step = computed(() => UNIT_STEPS[this.service.unit()]);
  protected readonly Scope = RotateScope;

  /** The cut, as shares of the shown page, for the shading over the preview. */
  protected readonly cut = computed(() => {
    const size = this.service.currentSize();
    const margins = this.service.margins();
    if (!size || CROP_SIDES.some(side => !Number.isFinite(margins[side]))) return null;
    const share = (points: number, whole: number): number =>
      Math.max(0, Math.min(100, (points / whole) * 100));
    return {
      top: share(margins.top, size.height),
      right: share(margins.right, size.width),
      bottom: share(margins.bottom, size.height),
      left: share(margins.left, size.width),
    };
  });
  protected readonly ratio = computed(() => {
    const size = this.service.currentSize();
    return size ? `${size.width} / ${size.height}` : '210 / 297';
  });
  /** What is wrong with the margins themselves, once the person tried to apply. */
  protected readonly problem = computed(() => {
    const key = this.service.error();
    return this.service.tried() && key && !key.includes('_RANGE_') ? key : null;
  });
  protected readonly showError = computed(
    () =>
      this.service.tried() ||
      (this.service.scope() === RotateScope.Pages && this.service.range().length > 0)
  );

  constructor() {
    super();
    this.service.reset();
  }

  protected onSide(side: CropSide, event: Event): void {
    const text = (event.target as HTMLInputElement).value.trim();
    this.service.setSide(side, text === '' ? 0 : Number(text));
  }

  protected onUnit(choice: string): void {
    const unit = LENGTH_UNITS.find(item => item === choice);
    if (unit) this.service.unit.set(unit);
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  protected autoCrop(): void {
    void this.service.autoCrop();
  }

  protected apply(): void {
    void this.service.apply();
  }
}

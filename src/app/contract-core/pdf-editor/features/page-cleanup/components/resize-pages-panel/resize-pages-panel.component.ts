import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { RotateScope } from '../../../../enums/rotate-scope.enum';
import { FeatureSelectComponent } from '../../../editor-port/components/feature-select/feature-select.component';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import type { FeatureSelectOption } from '../../../../types/editor-port-feature-select.types';
import type { PageSizePoints, ResizeFit, ResizeOrientation } from '../../../../types/page-cleanup.types';
import { LENGTH_UNITS, PAGE_PRESETS } from '../../../../constants/page-cleanup-5.constants';
import { type PagePresetId } from '../../../../types/page-cleanup-page-preset-id.types';
import { ResizePagesService } from '../../services/resize-pages.service';
import { PageScopeComponent } from '../page-scope/page-scope.component';
import { PageThumbComponent } from '../page-thumb/page-thumb.component';
import { UNIT_KEYS, UNIT_STEPS } from '../../../../constants/page-cleanup.constants';

/**
 * Puts pages on another page size: a standard or custom size, kept upright or turned, with the
 * old content scaled to fit or kept at its size, for the current page, a range or every page.
 */
@Component({
  selector: 'dc-pdf-resize-pages-panel',
  imports: [
    TranslatePipe,
    MatIconModule,
    FeatureSelectComponent,
    PageScopeComponent,
    PageThumbComponent,
  ],
  templateUrl: './resize-pages-panel.component.html',
  styleUrl: './resize-pages-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResizePagesPanelComponent extends FeatureDialog {
  protected readonly service = inject(ResizePagesService);
  protected readonly Scope = RotateScope;
  protected readonly presetOptions: readonly FeatureSelectOption[] = PAGE_PRESETS.map(preset => ({
    value: preset.id,
    key: preset.labelKey,
  }));
  protected readonly unitOptions: readonly FeatureSelectOption[] = LENGTH_UNITS.map(unit => ({
    value: unit,
    key: UNIT_KEYS[unit],
  }));
  protected readonly fits: readonly { value: ResizeFit; key: string }[] = [
    { value: 'scale', key: 'PDF_EDITOR_RESIZE_FIT_SCALE' },
    { value: 'keep', key: 'PDF_EDITOR_RESIZE_FIT_KEEP' },
  ];
  protected readonly orientations: readonly { value: ResizeOrientation; key: string }[] = [
    { value: 'keep', key: 'PDF_EDITOR_RESIZE_ORIENTATION_KEEP' },
    { value: 'portrait', key: 'PDF_EDITOR_RESIZE_ORIENTATION_PORTRAIT' },
    { value: 'landscape', key: 'PDF_EDITOR_RESIZE_ORIENTATION_LANDSCAPE' },
  ];
  protected readonly step = computed(() => UNIT_STEPS[this.service.unit()]);
  protected readonly custom = computed(() => this.service.preset() === 'custom');
  protected readonly problem = computed(() => {
    const key = this.service.error();
    return this.service.tried() && key && !key.includes('_RANGE_') ? key : null;
  });
  protected readonly showError = computed(
    () =>
      this.service.tried() ||
      (this.service.scope() === RotateScope.Pages && this.service.range().length > 0)
  );
  protected readonly ratio = computed(() => {
    const preview = this.service.preview();
    return preview ? `${preview.target.width} / ${preview.target.height}` : '210 / 297';
  });
  protected readonly summary = computed(() => {
    const target = this.service.preview()?.target;
    return target ? `${Math.round(target.width)} × ${Math.round(target.height)}` : '';
  });
  /** Where the old page lies on the new one, as shares of the new page. */
  protected readonly placed = computed(() => {
    const preview = this.service.preview();
    if (!preview) return null;
    const { source, target, layout } = preview;
    return {
      left: (layout.dx / target.width) * 100,
      top: (layout.dy / target.height) * 100,
      width: ((source.width * layout.scale) / target.width) * 100,
      height: ((source.height * layout.scale) / target.height) * 100,
    };
  });

  constructor() {
    super();
    this.service.reset();
  }

  protected onPreset(choice: string): void {
    const preset = PAGE_PRESETS.find(item => item.id === choice);
    if (preset) this.service.pickPreset(preset.id as PagePresetId);
  }

  protected onUnit(choice: string): void {
    const unit = LENGTH_UNITS.find(item => item === choice);
    if (unit) this.service.unit.set(unit);
  }

  protected onSize(side: keyof PageSizePoints, event: Event): void {
    const text = (event.target as HTMLInputElement).value.trim();
    this.service.setCustom(side, text === '' ? Number.NaN : Number(text));
  }

  protected apply(): void {
    void this.service.apply();
  }
}

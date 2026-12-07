import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, linkedSignal, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { WatermarkService } from '../../../core/services/watermark/watermark.service';
import type { WatermarkRequest } from '../../../core/services/watermark/models/watermark.model';
import { DEFAULT_TEXT_WATERMARK, type TextWatermark } from '../../../engine/watermark';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { FileButton } from '../../../shared/ui/file-button/file-button.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { AUTO, WATERMARK_PRESETS, WATERMARK_SCALES, WATERMARK_SIZES, WATERMARK_SWATCHES } from './constants/watermark-dialog.constants';
import type { WatermarkKind } from './types/watermark-dialog.types';

/**
 * Design > Watermark: text (a preset or one's own, with font, size, colour, diagonal or level
 * layout and half transparency) or a picture (scaled, washed out), behind every page, or removed.
 */
@Component({
  selector: 'dc-wce-watermark-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, ColorField, Dialog, Dropdown, FileButton, Segmented, TextField, TranslatePipe],
  templateUrl: './watermark-dialog.component.html',
  styleUrl: './watermark-dialog.component.scss',
})
export class WatermarkDialog {
  readonly request = input.required<WatermarkRequest>();
  readonly closed = output<void>();
  private readonly watermark = inject(WatermarkService);
  private readonly session = inject(EditorSessionService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  private readonly start = computed<TextWatermark>(() => {
    const spec = this.request().spec;
    return spec?.kind === 'text' ? spec : { ...DEFAULT_TEXT_WATERMARK, text: this.request().text };
  });
  protected readonly kind = linkedSignal<WatermarkKind>(() => (this.request().spec?.kind === 'picture' ? 'picture' : 'text'));
  protected readonly text = linkedSignal(() => this.start().text);
  protected readonly color = linkedSignal(() => this.start().color);
  protected readonly font = linkedSignal(() => this.start().font);
  protected readonly size = linkedSignal(() => this.start().size);
  protected readonly diagonal = linkedSignal(() => this.start().diagonal);
  protected readonly semitransparent = linkedSignal(() => this.start().semitransparent);
  protected readonly picture = signal<File | null>(null);
  protected readonly pictureUrl = signal<string | null>(null);
  protected readonly scale = signal<string>(AUTO);
  protected readonly washout = signal(true);

  protected readonly presets = WATERMARK_PRESETS;
  protected readonly swatches = WATERMARK_SWATCHES;
  protected readonly fonts = this.session.fontOptions;
  protected readonly kinds: SegmentOption<WatermarkKind>[] = [
    { value: 'text', label: this.t('WORD_EDITOR_WATERMARK_KIND_TEXT'), testId: 'watermark-kind-text' },
    { value: 'picture', label: this.t('WORD_EDITOR_WATERMARK_KIND_PICTURE'), testId: 'watermark-kind-picture' },
  ];
  protected readonly layouts: SegmentOption<string>[] = [
    { value: 'diagonal', label: this.t('WORD_EDITOR_WATERMARK_DIAGONAL'), testId: 'watermark-layout-diagonal' },
    { value: 'horizontal', label: this.t('WORD_EDITOR_WATERMARK_HORIZONTAL'), testId: 'watermark-layout-horizontal' },
  ];
  protected readonly sizes: DropdownOption[] = WATERMARK_SIZES.map(n => ({
    value: n === null ? AUTO : String(n),
    label: n === null ? this.t('WORD_EDITOR_WATERMARK_AUTO') : String(n),
    testId: 'watermark-size-' + (n ?? AUTO),
  }));
  protected readonly scales: DropdownOption[] = WATERMARK_SCALES.map(n => ({
    value: n === null ? AUTO : String(n),
    label: n === null ? this.t('WORD_EDITOR_WATERMARK_AUTO') : `${Math.round(n * 100)}%`,
    testId: 'watermark-scale-' + (n === null ? AUTO : Math.round(n * 100)),
  }));
  protected readonly sizeValue = computed(() => (this.size() === null ? AUTO : String(this.size())));
  protected readonly canApply = computed(() => (this.kind() === 'text' ? !!this.text().trim() : !!this.picture()));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.revoke());
  }

  protected usePreset(key: string): void {
    this.text.set(this.t(key));
  }

  protected setSize(value: string): void {
    this.size.set(value === AUTO ? null : Number(value));
  }

  protected setColor(hex: string): void {
    this.color.set(hex.toUpperCase());
  }

  protected choose(file: File): void {
    this.revoke();
    this.picture.set(file);
    this.pictureUrl.set(URL.createObjectURL(file));
  }

  private revoke(): void {
    const url = this.pictureUrl();
    if (url) URL.revokeObjectURL(url);
  }

  protected async apply(): Promise<void> {
    if (this.kind() === 'text') {
      this.watermark.applyText({
        kind: 'text',
        text: this.text(),
        color: this.color(),
        font: this.font(),
        size: this.size(),
        diagonal: this.diagonal(),
        semitransparent: this.semitransparent(),
      });
      return;
    }
    const file = this.picture();
    if (!file) return;
    const scale = this.scale();
    await this.watermark.applyPicture(file, file.name || 'watermark.png', { scale: scale === AUTO ? null : Number(scale), washout: this.washout() });
  }

  protected remove(): void {
    this.watermark.remove();
  }
}

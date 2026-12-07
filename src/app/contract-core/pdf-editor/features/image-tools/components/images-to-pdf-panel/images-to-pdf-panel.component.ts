import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ImagePageSize } from '@contract-core/pdf-library/enums/image-page-size.enum';
import { FeatureSelectComponent } from '../../../editor-port/components/feature-select/feature-select.component';
import { byteSizeText } from '../../../editor-port/byte-size.util';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import type { FeatureSelectOption } from '../../../../types/editor-port-feature-select.types';
import { featureOptions } from '../../../editor-port/feature-select.util';
import { ImageRejection } from '../../../../enums/image-tools-image-rejection.enum';
import { ImageToolStage } from '../../../../enums/image-tools-image-tool-stage.enum';
import { InsertPosition } from '../../../../enums/image-tools-insert-position.enum';
import { MarginChoice } from '../../../../enums/image-tools-margin-choice.enum';
import { ImagesToPdfService } from '../../services/images-to-pdf/images-to-pdf.service';

function pick<T extends string>(values: readonly T[], value: string): T | undefined {
  return values.find(item => item === value);
}

/**
 * Pictures to PDF: choose PNG, JPG or WebP pictures, put them in order (drag a row or use the
 * arrows), turn or remove them, choose the page size and margin, then add them to the open
 * document at a position or download them as a new PDF.
 */
@Component({
  selector: 'dc-pdf-images-to-pdf-panel',
  imports: [TranslatePipe, MatIconModule, FeatureSelectComponent],
  templateUrl: './images-to-pdf-panel.component.html',
  styleUrl: './images-to-pdf-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImagesToPdfPanelComponent extends FeatureDialog {
  protected readonly service = inject(ImagesToPdfService);

  protected readonly Stage = ImageToolStage;
  protected readonly sizes: readonly ImagePageSize[] = [
    ImagePageSize.A4,
    ImagePageSize.Letter,
    ImagePageSize.Fit,
  ];
  protected readonly margins: readonly MarginChoice[] = [
    MarginChoice.None,
    MarginChoice.Small,
    MarginChoice.Medium,
    MarginChoice.Large,
  ];
  protected readonly positions: readonly InsertPosition[] = [
    InsertPosition.AfterCurrent,
    InsertPosition.Start,
    InsertPosition.End,
  ];
  protected readonly sizeOptions = featureOptions(this.sizes, {
    [ImagePageSize.A4]: 'PDF_EDITOR_IMG2PDF_SIZE_A4',
    [ImagePageSize.Letter]: 'PDF_EDITOR_IMG2PDF_SIZE_LETTER',
    [ImagePageSize.Fit]: 'PDF_EDITOR_IMG2PDF_SIZE_FIT',
  });
  protected readonly marginOptions = featureOptions(this.margins, {
    [MarginChoice.None]: 'PDF_EDITOR_IMG2PDF_MARGIN_NONE',
    [MarginChoice.Small]: 'PDF_EDITOR_IMG2PDF_MARGIN_SMALL',
    [MarginChoice.Medium]: 'PDF_EDITOR_IMG2PDF_MARGIN_MEDIUM',
    [MarginChoice.Large]: 'PDF_EDITOR_IMG2PDF_MARGIN_LARGE',
  });
  protected readonly positionOptions = computed((): readonly FeatureSelectOption[] =>
    featureOptions(this.positions, {
      [InsertPosition.AfterCurrent]: 'PDF_EDITOR_IMG2PDF_POS_AFTER',
      [InsertPosition.Start]: 'PDF_EDITOR_IMG2PDF_POS_START',
      [InsertPosition.End]: 'PDF_EDITOR_IMG2PDF_POS_END',
    })
  );
  protected readonly rejectionKeys: Record<ImageRejection, string> = {
    [ImageRejection.Unsupported]: 'PDF_EDITOR_IMG2PDF_REJECT_UNSUPPORTED',
    [ImageRejection.TooLarge]: 'PDF_EDITOR_IMG2PDF_REJECT_LARGE',
    [ImageRejection.Unreadable]: 'PDF_EDITOR_IMG2PDF_REJECT_UNREADABLE',
    [ImageRejection.TooMany]: 'PDF_EDITOR_IMG2PDF_REJECT_MANY',
    [ImageRejection.TotalTooLarge]: 'PDF_EDITOR_IMG2PDF_REJECT_TOTAL',
  };
  protected readonly dragging = signal<string | null>(null);
  protected readonly dragOver = signal<string | null>(null);

  constructor() {
    super();
    this.service.open();
  }

  protected override close(): void {
    this.service.dispose();
    super.close();
  }

  private readonly translate = inject(TranslateService);

  protected size(bytes: number): string {
    return byteSizeText(bytes, (key, params) => this.translate.instant(key, params));
  }

  protected onFiles(input: HTMLInputElement): void {
    const files = [...(input.files ?? [])];
    input.value = '';
    void this.service.addFiles(files);
  }

  protected onDropFiles(event: DragEvent): void {
    const files = [...(event.dataTransfer?.files ?? [])];
    if (!files.length) return;
    event.preventDefault();
    void this.service.addFiles(files);
  }

  protected allowDrop(event: DragEvent): void {
    event.preventDefault();
  }

  protected onSize(choice: string): void {
    const size = pick(this.sizes, choice);
    if (size) this.service.size.set(size);
  }

  protected onRecognise(event: Event): void {
    this.service.recogniseText.set((event.target as HTMLInputElement).checked);
  }

  protected onMargin(choice: string): void {
    const margin = pick(this.margins, choice);
    if (margin) this.service.margin.set(margin);
  }

  protected onPosition(choice: string): void {
    const position = pick(this.positions, choice);
    if (position) this.service.position.set(position);
  }

  protected dragStart(id: string, event: DragEvent): void {
    this.dragging.set(id);
    event.dataTransfer?.setData('text/plain', id);
  }

  protected dragEnter(id: string, event: DragEvent): void {
    if (!this.dragging()) return;
    event.preventDefault();
    this.dragOver.set(id);
  }

  protected dropOn(id: string, event: DragEvent): void {
    const from = this.dragging();
    this.endDrag();
    if (!from || from === id) return;
    event.preventDefault();
    const target = this.service.pictures().findIndex(picture => picture.id === id);
    this.service.moveTo(from, target);
  }

  protected endDrag(): void {
    this.dragging.set(null);
    this.dragOver.set(null);
  }

  protected async add(): Promise<void> {
    if (await this.service.insert()) this.close();
  }

  protected async saveNew(): Promise<void> {
    await this.service.saveAsNew();
  }
}

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { EmbeddedImageKind } from '@contract-core/pdf-library/types/tools-extract-images.types';
import { byteSizeText } from '../../../editor-port/byte-size.util';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { ImageToolStage } from '../../../../enums/image-tools-image-tool-stage.enum';
import { ToolBlock } from '../../../../enums/image-tools-tool-block.enum';
import { ExtractImagesService } from '../../services/extract-images/extract-images.service';

/**
 * Pictures in the PDF: every picture the pages draw, with a preview, its page, size and format;
 * choose some or all and save them as one ZIP archive (a single one as a plain file).
 */
@Component({
  selector: 'dc-pdf-extract-images-panel',
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './extract-images-panel.component.html',
  styleUrl: './extract-images-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExtractImagesPanelComponent extends FeatureDialog {
  protected readonly service = inject(ExtractImagesService);

  protected readonly Stage = ImageToolStage;
  protected readonly Kind = EmbeddedImageKind;
  protected readonly blockKeys: Record<ToolBlock, string> = {
    [ToolBlock.Protected]: 'PDF_EDITOR_EXTRACT_IMG_BLOCKED_PROTECTED',
    [ToolBlock.Unreadable]: 'PDF_EDITOR_EXTRACT_IMG_BLOCKED_UNREADABLE',
  };
  protected readonly broken = signal<ReadonlySet<string>>(new Set());
  protected readonly stoppable = computed(
    () =>
      this.service.stage() === ImageToolStage.Working ||
      this.service.stage() === ImageToolStage.Zipping
  );

  constructor() {
    super();
    void this.service.open();
  }

  protected override close(): void {
    this.service.release();
    super.close();
  }

  private readonly translate = inject(TranslateService);

  protected size(bytes: number): string {
    return byteSizeText(bytes, (key, params) => this.translate.instant(key, params));
  }

  protected pagesLabel(pages: readonly number[]): string {
    const shown = pages.slice(0, 4).map(page => page + 1);
    return pages.length > shown.length ? `${shown.join(', ')}…` : shown.join(', ');
  }

  protected markBroken(id: string): void {
    this.broken.update(current => new Set(current).add(id));
  }

  protected save(): void {
    void this.service.save();
  }

  protected stop(): void {
    this.service.cancel();
    this.focusHeading();
  }
}

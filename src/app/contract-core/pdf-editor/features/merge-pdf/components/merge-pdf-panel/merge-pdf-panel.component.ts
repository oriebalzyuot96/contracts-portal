import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { FeatureSelectComponent } from '../../../editor-port/components/feature-select/feature-select.component';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { featureOptions } from '../../../editor-port/feature-select.util';
import { ImageToolStage } from '../../../../enums/image-tools-image-tool-stage.enum';
import { MergeFileState } from '../../../../enums/pdf-merge-file-state.enum';
import { MergePlacement } from '../../../../enums/pdf-merge-placement.enum';
import { MergePdfService } from '../../services/merge-pdf/merge-pdf.service';

/**
 * Merge PDFs: choose several PDF files, see each one's page count (or why it cannot be used),
 * put them in order (drag a row or use the arrows), remove any, choose where they go (before or
 * after the document, or after a page), then add them all as one step.
 */
@Component({
  selector: 'dc-pdf-merge-pdf-panel',
  imports: [TranslatePipe, MatIconModule, FeatureSelectComponent],
  templateUrl: './merge-pdf-panel.component.html',
  styleUrl: './merge-pdf-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MergePdfPanelComponent extends FeatureDialog {
  protected readonly service = inject(MergePdfService);

  protected readonly Stage = ImageToolStage;
  protected readonly State = MergeFileState;
  protected readonly Placement = MergePlacement;
  private readonly placements: readonly MergePlacement[] = [
    MergePlacement.End,
    MergePlacement.Start,
    MergePlacement.AfterPage,
  ];
  protected readonly placementOptions = featureOptions(this.placements, {
    [MergePlacement.End]: 'PDF_EDITOR_MERGE_PDF_PLACE_END',
    [MergePlacement.Start]: 'PDF_EDITOR_MERGE_PDF_PLACE_START',
    [MergePlacement.AfterPage]: 'PDF_EDITOR_MERGE_PDF_PLACE_AFTER',
  });
  protected readonly stateKeys: Record<MergeFileState, string> = {
    [MergeFileState.Reading]: 'PDF_EDITOR_MERGE_PDF_READING',
    [MergeFileState.Ready]: 'PDF_EDITOR_MERGE_PDF_PAGES',
    [MergeFileState.Protected]: 'PDF_EDITOR_MERGE_PDF_PROTECTED',
    [MergeFileState.Unreadable]: 'PDF_EDITOR_MERGE_PDF_UNREADABLE',
  };
  protected readonly dragging = signal<string | null>(null);
  protected readonly dragOver = signal<string | null>(null);
  /** Whether files from outside are being dragged over the drop zone. */
  protected readonly fileOver = signal(false);

  constructor() {
    super();
    this.service.open();
  }

  protected override close(): void {
    this.service.dispose();
    super.close();
  }

  protected onFiles(input: HTMLInputElement): void {
    const files = [...(input.files ?? [])];
    input.value = '';
    void this.service.addFiles(files);
  }

  protected onDropFiles(event: DragEvent): void {
    this.fileOver.set(false);
    if (this.dragging()) return;
    const files = [...(event.dataTransfer?.files ?? [])];
    if (!files.length) return;
    event.preventDefault();
    void this.service.addFiles(files);
  }

  protected onZoneEnter(event: DragEvent): void {
    if (this.dragging()) return;
    event.preventDefault();
    this.fileOver.set(true);
  }

  /** Leaving for one of the zone's own children is not leaving the zone. */
  protected onZoneLeave(event: DragEvent): void {
    const zone = event.currentTarget;
    const to = event.relatedTarget;
    if (zone instanceof Node && to instanceof Node && zone.contains(to)) return;
    this.fileOver.set(false);
  }

  protected allowDrop(event: DragEvent): void {
    event.preventDefault();
  }

  protected onPlacement(choice: string): void {
    const placement = this.placements.find(item => item === choice);
    if (placement) this.service.placement.set(placement);
  }

  protected onAfterPage(input: HTMLInputElement): void {
    this.service.afterPageText.set(input.value);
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
    if (!from) return;
    event.preventDefault();
    event.stopPropagation();
    if (from === id) return;
    const target = this.service.files().findIndex(file => file.id === id);
    this.service.moveTo(from, target);
  }

  protected endDrag(): void {
    this.dragging.set(null);
    this.dragOver.set(null);
  }

  protected async merge(): Promise<void> {
    if (await this.service.merge()) this.close();
  }
}

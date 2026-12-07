import { PdfPagesPipe } from '../../../../shared/helper/pdf-pages.pipe';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { ImageToolStage } from '../../../../enums/image-tools-image-tool-stage.enum';
import { RangeProblem } from '../../../../enums/image-tools-range-problem.enum';
import { SplitMode } from '../../../../enums/image-tools-split-mode.enum';
import { ToolBlock } from '../../../../enums/image-tools-tool-block.enum';
import { SplitRangesService } from '../../services/split-ranges/split-ranges.service';

/**
 * Split by page ranges: cut the document by ranges (`1-3, 4-6, 7-`), every N pages or one file per
 * page; name the files from a pattern with `{name}` and `{n}`; see the files with their pages and
 * download each one or all of them as a ZIP archive.
 */
@Component({
  selector: 'dc-pdf-split-ranges-panel',
  imports: [PdfPagesPipe, TranslatePipe, MatIconModule],
  templateUrl: './split-ranges-panel.component.html',
  styleUrl: './split-ranges-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SplitRangesPanelComponent extends FeatureDialog {
  protected readonly service = inject(SplitRangesService);
  protected readonly host = inject(PDF_FEATURE_HOST);

  protected readonly Stage = ImageToolStage;
  protected readonly Mode = SplitMode;
  protected readonly modes: readonly SplitMode[] = [
    SplitMode.Ranges,
    SplitMode.Every,
    SplitMode.Single,
  ];
  protected readonly modeKeys: Record<SplitMode, string> = {
    [SplitMode.Ranges]: 'PDF_EDITOR_SPLIT_RANGE_MODE_RANGES',
    [SplitMode.Every]: 'PDF_EDITOR_SPLIT_RANGE_MODE_EVERY',
    [SplitMode.Single]: 'PDF_EDITOR_SPLIT_RANGE_MODE_SINGLE',
  };
  protected readonly modeIcons: Record<SplitMode, string> = {
    [SplitMode.Ranges]: 'segment',
    [SplitMode.Every]: 'view_week',
    [SplitMode.Single]: 'filter_1',
  };
  protected readonly problemKeys: Record<RangeProblem, string> = {
    [RangeProblem.Empty]: 'PDF_EDITOR_SPLIT_RANGE_PROBLEM_EMPTY',
    [RangeProblem.Invalid]: 'PDF_EDITOR_SPLIT_RANGE_PROBLEM_INVALID',
    [RangeProblem.OutOfRange]: 'PDF_EDITOR_SPLIT_RANGE_PROBLEM_OUT_PAGES',
  };
  protected readonly blockKeys: Record<ToolBlock, string> = {
    [ToolBlock.Protected]: 'PDF_EDITOR_SPLIT_RANGE_BLOCKED_PROTECTED',
    [ToolBlock.Unreadable]: 'PDF_EDITOR_SPLIT_RANGE_BLOCKED_UNREADABLE',
  };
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

  protected onRanges(input: HTMLInputElement): void {
    this.service.ranges.set(input.value);
  }

  protected onEvery(input: HTMLInputElement): void {
    this.service.every.set(Math.floor(Number(input.value)));
  }

  protected onPattern(input: HTMLInputElement): void {
    this.service.pattern.set(input.value);
  }

  protected download(index: number): void {
    void this.service.downloadPart(index);
  }

  protected downloadAll(): void {
    void this.service.downloadAll();
  }

  protected stop(): void {
    this.service.cancel();
    this.focusHeading();
  }
}

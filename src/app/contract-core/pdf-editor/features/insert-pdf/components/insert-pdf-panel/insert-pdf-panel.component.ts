import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { ImageToolStage } from '../../../../enums/image-tools-image-tool-stage.enum';
import { RangeProblem } from '../../../../enums/image-tools-range-problem.enum';
import { ToolBlock } from '../../../../enums/image-tools-tool-block.enum';
import { InsertPdfScope } from '../../../../enums/pdf-scope.enum';
import { InsertPdfService } from '../../services/insert-pdf/insert-pdf.service';

/**
 * Insert pages from another PDF: the chosen file and its page count, all of its pages or the ones
 * typed (`1-3, 5, 8-`) with how many that makes, where they go, and Insert.
 */
@Component({
  selector: 'dc-pdf-insert-pdf-panel',
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './insert-pdf-panel.component.html',
  styleUrl: './insert-pdf-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InsertPdfPanelComponent extends FeatureDialog {
  protected readonly service = inject(InsertPdfService);

  protected readonly Stage = ImageToolStage;
  protected readonly Scope = InsertPdfScope;
  protected readonly scopes: readonly InsertPdfScope[] = [InsertPdfScope.All, InsertPdfScope.Pages];
  protected readonly scopeKeys: Record<InsertPdfScope, string> = {
    [InsertPdfScope.All]: 'PDF_EDITOR_INSERT_PDF_ALL',
    [InsertPdfScope.Pages]: 'PDF_EDITOR_INSERT_PDF_SOME',
  };
  protected readonly problemKeys: Record<RangeProblem, string> = {
    [RangeProblem.Empty]: 'PDF_EDITOR_INSERT_PDF_PROBLEM_EMPTY',
    [RangeProblem.Invalid]: 'PDF_EDITOR_INSERT_PDF_PROBLEM_INVALID',
    [RangeProblem.OutOfRange]: 'PDF_EDITOR_INSERT_PDF_PROBLEM_OUT',
  };
  protected readonly blockKeys: Record<ToolBlock, string> = {
    [ToolBlock.Protected]: 'PDF_EDITOR_INSERT_PDF_PROTECTED',
    [ToolBlock.Unreadable]: 'PDF_EDITOR_INSERT_PDF_UNREADABLE',
  };

  protected override close(): void {
    this.service.release();
    super.close();
  }

  protected onRanges(input: HTMLInputElement): void {
    this.service.ranges.set(input.value);
  }

  protected onRangesEnter(event: Event): void {
    event.preventDefault();
    void this.service.insert();
  }

  protected insert(): void {
    void this.service.insert();
  }
}

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { CompareSide, CompareSource } from '../../../core/enums/compare-documents.enum';
import { CompareDocumentsService } from '../../../core/services/compare-documents/compare-documents.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { FileButton } from '../../../shared/ui/file-button/file-button.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { ProgressRing } from '../../../shared/ui/progress-ring/progress-ring.component';
import { DOCX_ACCEPT } from '../constants/editor-menu.constants';

/** Review > Compare: choose the original and the revised document, swap them, then compare. */
@Component({
  selector: 'dc-wce-compare-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, FileButton, Icon, IconButton, ProgressRing, TranslatePipe],
  templateUrl: './compare-dialog.component.html',
  styleUrl: './compare-dialog.component.scss',
})
export class CompareDialog {
  protected readonly compare = inject(CompareDocumentsService);
  protected readonly Side = CompareSide;
  protected readonly Source = CompareSource;
  protected readonly accept = DOCX_ACCEPT;
  protected readonly sides = [
    { side: CompareSide.Original, slot: this.compare.original, heading: 'WORD_EDITOR_COMPARE_ORIGINAL' },
    { side: CompareSide.Revised, slot: this.compare.revised, heading: 'WORD_EDITOR_COMPARE_REVISED' },
  ] as const;
}

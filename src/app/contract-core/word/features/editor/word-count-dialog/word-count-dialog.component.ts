import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CountSummary } from '../../../core/models/editor.models';
import { TranslatePipe } from '@ngx-translate/core';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';

/** Word, character, paragraph and page counts for the document and the selection. */
@Component({
  selector: 'dc-wce-word-count-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dialog, TranslatePipe],
  templateUrl: './word-count-dialog.component.html',
  styleUrl: './word-count-dialog.component.scss',
})
export class WordCountDialog {
  readonly summary = input.required<CountSummary>();
  readonly closed = output<void>();
}

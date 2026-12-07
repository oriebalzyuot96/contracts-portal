import { A11yModule } from '@angular/cdk/a11y';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  input,
  output,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { DownloadFields } from '../../enums/download-fields.enum';

/**
 * Asked as a download starts: write the filled-in fields into the PDF, or download the document
 * as it is. The download options (accessible file, fast web view, smaller file) are one step away.
 */
@Component({
  selector: 'dc-pdf-download-choice',
  imports: [A11yModule, MatIconModule, TranslatePipe],
  templateUrl: './pdf-download-choice.component.html',
  styleUrl: './pdf-download-choice.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(keydown.escape)': 'cancel($event)' },
})
export class PdfDownloadChoiceComponent {
  /** The download options can be opened from here. */
  readonly showOptions = input(true);
  /** The Word copy is offered only where the editor's Download as Word feature is on. */
  readonly allowWord = input(true);
  readonly chosen = output<DownloadFields>();
  readonly options = output<void>();
  readonly cancelled = output<void>();

  protected readonly Fields = DownloadFields;
  private readonly firstChoice = viewChild<ElementRef<HTMLButtonElement>>('firstChoice');

  constructor() {
    // A menu that opened the question gives the focus back to its own button as it closes.
    afterNextRender(() => this.firstChoice()?.nativeElement.focus());
  }

  protected cancel(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.cancelled.emit();
  }
}

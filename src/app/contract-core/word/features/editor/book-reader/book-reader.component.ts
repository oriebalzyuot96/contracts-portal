import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ContractReadingService } from 'src/app/core/services/appearance/contract-reading.service';
import { BookReaderService } from '../../../core/services/book-reader/book-reader.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Icon } from '../../../shared/ui/icon/icon.component';

/** The book reader's full-screen view: a cover, then pages of the document's text. */
@Component({
  selector: 'dc-wce-book-reader',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, IconButton, TranslatePipe],
  templateUrl: './book-reader.component.html',
  styleUrl: './book-reader.component.scss',
  host: {
    '(document:keydown.escape)': 'book.close()',
    '(keydown.arrowright)': 'turn($event, 1)',
    '(keydown.arrowleft)': 'turn($event, -1)',
  },
})
export class BookReader {
  protected readonly book = inject(BookReaderService);
  protected readonly session = inject(EditorSessionService);
  protected readonly reading = inject(ContractReadingService);
  private readonly dialog = viewChild.required<ElementRef<HTMLElement>>('dialog');

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.focus({ preventScroll: true }));
  }

  /** The right arrow turns forward in a left-to-right page and back in a right-to-left one. */
  protected turn(event: Event, direction: 1 | -1): void {
    event.preventDefault();
    const rtl = getComputedStyle(this.dialog().nativeElement).direction === 'rtl';
    this.book.go(this.book.at() + (rtl ? -direction : direction));
  }
}

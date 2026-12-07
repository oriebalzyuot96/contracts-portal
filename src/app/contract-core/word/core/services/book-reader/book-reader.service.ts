import { computed, inject, Injectable, signal } from '@angular/core';
import { ContractReadingService } from 'src/app/core/services/appearance/contract-reading.service';
import { bookPageChars, paginateBook } from '../../../engine/book-reader';
import { paragraphText } from '../../../engine/model';
import { EditorSessionService } from '../editor-session/editor-session.service';

/** "Read as text": the document as the cover and pages of a book, turned one page at a time. */
@Injectable()
export class BookReaderService {
  private readonly session = inject(EditorSessionService);
  private readonly reading = inject(ContractReadingService);
  private readonly source = signal<{ text: string; rtl: boolean }[]>([]);

  readonly isOpen = signal(false);
  /** 0 is the cover; the pages follow. */
  readonly index = signal(0);
  readonly pages = computed(() => paginateBook(this.source(), bookPageChars(this.reading.reader().size)));
  /** The cover and the pages. */
  readonly total = computed(() => this.pages().length + 1);
  /** Where the reader is, kept inside the book when a text size change shortens it. */
  readonly at = computed(() => Math.min(this.index(), this.total() - 1));
  readonly page = computed(() => (this.at() > 0 ? this.pages()[this.at() - 1] : null));

  show(): void {
    const editor = this.session.editor;
    if (!editor) return;
    this.source.set(
      editor.paragraphs().map(p => ({ text: paragraphText(p), rtl: !!editor.doc.styles.para(p.pPr).bidi }))
    );
    this.index.set(0);
    this.isOpen.set(true);
  }

  close(): void {
    this.isOpen.set(false);
  }

  go(index: number): void {
    this.index.set(Math.min(Math.max(index, 0), this.total() - 1));
  }

  next(): void {
    this.go(this.at() + 1);
  }

  previous(): void {
    this.go(this.at() - 1);
  }
}

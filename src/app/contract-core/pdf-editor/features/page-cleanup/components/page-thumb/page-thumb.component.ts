import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { PAGE_EDIT_PORT } from '../../../../constants/page-cleanup-6.constants';

/** A small picture of one page of the open document, drawn when the dialog shows it. */
@Component({
  selector: 'dc-pdf-page-thumb',
  templateUrl: './page-thumb.component.html',
  styleUrl: './page-thumb.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageThumbComponent {
  private readonly port = inject(PAGE_EDIT_PORT);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private drawing = 0;

  /** The page, 0-based. */
  readonly page = input.required<number>();
  /** About how many pixels wide to draw it. */
  readonly width = input(96);
  protected readonly ready = signal(false);

  constructor() {
    effect(() => {
      const page = this.page();
      const width = this.width();
      this.port.documentRevision();
      untracked(() => void this.draw(page, width));
    });
  }

  private async draw(page: number, width: number): Promise<void> {
    const run = ++this.drawing;
    this.ready.set(false);
    const source = await this.port.renderPage(page, width);
    if (run !== this.drawing || !source) return;
    const target = this.canvas().nativeElement;
    target.width = source.width;
    target.height = source.height;
    target.getContext('2d')?.drawImage(source, 0, 0);
    this.ready.set(true);
  }
}

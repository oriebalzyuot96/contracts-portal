import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { TranslateModule } from '@ngx-translate/core';
import { type TextBox } from '../../models/text-edit-text-box.model';
import { OverflowFix } from '../../enums/text-overflow-fix.enum';
import { PdfTextService } from '../../services/text/pdf-text.service';

const FIXES: readonly { fix: OverflowFix; label: string }[] = [
  { fix: OverflowFix.Grow, label: 'PDF_EDITOR_OVERFLOW_GROW' },
  { fix: OverflowFix.Shrink, label: 'PDF_EDITOR_OVERFLOW_SHRINK' },
  { fix: OverflowFix.Push, label: 'PDF_EDITOR_OVERFLOW_PUSH' },
];

/**
 * A red bar along the bottom of a text box whose text reaches past the page or into the box
 * below, with a menu to fit it: grow the box, shrink the font, or push the boxes below down.
 * A fit that would still overlap or leave the page is shown but cannot be chosen. It has to sit
 * inside the box's element, next to the editable text it measures.
 */
@Component({
  selector: 'dc-pdf-overflow',
  imports: [TranslateModule, MatMenuModule],
  templateUrl: './pdf-overflow.component.html',
  styleUrl: './pdf-overflow.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfOverflowComponent {
  private readonly text = inject(PdfTextService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly box = input.required<TextBox>();
  readonly zoom = input(1);

  protected readonly fixes = FIXES;
  private readonly measured = signal(0);
  /** The height the text needs, in points: as shown while it is edited, else the box's own. */
  private readonly content = computed(() => this.measured() || this.box().rect.height);
  protected readonly check = computed(() => this.text.overflowOf(this.box(), this.content()));
  protected readonly fits = computed(() => {
    const box = this.box();
    const content = this.content();
    return new Map(
      FIXES.map(({ fix }) => [fix, this.text.overflowPlan(box, fix, content).fits] as const)
    );
  });

  constructor() {
    afterRenderEffect(() => {
      this.box();
      const zoom = this.zoom() || 1;
      const editable = this.host.parentElement?.querySelector<HTMLElement>('.tl-editable');
      this.measured.set(editable ? editable.offsetHeight / zoom : 0);
    });
  }

  protected choose(fix: OverflowFix): void {
    this.text.fitOverflow(this.box().id, fix, this.content());
  }
}

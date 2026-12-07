import { PdfPagesPipe } from '../../shared/helper/pdf-pages.pipe';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { PdfFieldStore } from '../../services/field-store/pdf-field-store.service';
import { placeMenu } from '../../pdf-menu';
import { otherPages, parsePageList } from '../../pdf-repeat';
import { RepeatChoice } from '../../enums/repeat-choice.enum';

/**
 * Places copies of one field at the same spot on other pages: all of them, or the pages typed
 * ("2, 4-6"). The field's own page is never repeated onto.
 */
@Component({
  selector: 'dc-pdf-repeat-panel',
  imports: [PdfPagesPipe, TranslateModule],
  templateUrl: './pdf-repeat-panel.component.html',
  styleUrl: './pdf-repeat-panel.component.scss',
  host: { '(document:pointerdown)': 'onOutside($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfRepeatPanelComponent {
  protected readonly RepeatChoice = RepeatChoice;
  private readonly context = inject(PdfEditorContext);
  private readonly store = inject(PdfFieldStore);
  private readonly engine = inject(PdfEngine);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  protected readonly state = this.context.repeatPanel;
  protected readonly pageCount = this.engine.pagesCount;
  protected readonly ownPage = computed(() => {
    const s = this.state();
    return (s && this.store.byId().get(s.id)?.page) ?? 0;
  });
  protected readonly choice = linkedSignal<RepeatChoice>(() => (this.state(), RepeatChoice.All));
  protected readonly text = linkedSignal(() => (this.state(), ''));
  protected readonly result = computed(() =>
    this.choice() === 'all'
      ? { pages: otherPages(this.pageCount(), this.ownPage()), error: null }
      : parsePageList(this.text(), this.pageCount(), this.ownPage())
  );
  protected readonly position = signal({ left: 0, top: 0 });

  constructor() {
    afterRenderEffect(() => {
      const s = this.state();
      const panel = this.panel()?.nativeElement;
      if (!s || !panel) return;
      this.position.set(
        placeMenu(s.x, s.y, panel.offsetWidth, panel.offsetHeight, innerWidth, innerHeight)
      );
      panel.querySelector<HTMLInputElement>('input[type=radio]')?.focus();
    });
  }

  protected apply(): void {
    const s = this.state();
    const { pages, error } = this.result();
    if (!s || error || !pages.length) return;
    this.close();
    this.context.repeatOnPages(s.id, pages);
  }

  protected close(): void {
    this.context.repeatPanel.set(null);
  }

  protected onOutside(event: Event): void {
    if (this.state() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }
}

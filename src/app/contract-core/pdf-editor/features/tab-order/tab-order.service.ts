import { computed, inject, Injectable } from '@angular/core';
import { LanguageCodeEnum } from '../../../../shared/types/enums/language-code.enum';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfFieldStore } from '../../services/field-store/pdf-field-store.service';
import { hasExplicitOrder, moveInOrder, orderByReading, resetOrder, tabNumbers } from './tab-order';
import { type TabOrderEdit } from '../../models/tab-order-edit.model';

const OWNS_KEYS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** The numbered Tab order of the fields: shows it, and changes it as undoable edits. */
@Injectable()
export class PdfTabOrder {
  private readonly context = inject(PdfEditorContext);
  private readonly store = inject(PdfFieldStore);

  readonly offered = computed(() => this.context.features().tabOrder && this.context.editing());
  readonly visible = computed(() => this.offered() && this.context.tabOrderOn());
  readonly numbers = computed(() => tabNumbers(this.store.fields(), this.rtl()));
  readonly hasExplicit = computed(() => hasExplicitOrder(this.store.fields()));
  readonly selectedNumber = computed(() => {
    const id = this.store.selectedId();
    return id === null ? null : (this.numbers().get(id) ?? null);
  });
  readonly canMoveUp = computed(() => (this.selectedNumber() ?? 1) > 1);
  readonly canMoveDown = computed(() => {
    const number = this.selectedNumber();
    return number !== null && number < this.numbers().size;
  });

  toggle(): void {
    this.context.tabOrderOn.set(!this.context.tabOrderOn());
  }

  orderByReading(): void {
    this.apply(orderByReading(this.store.fields(), this.rtl()));
  }

  reset(): void {
    this.apply(resetOrder(this.store.fields()));
  }

  moveSelected(delta: -1 | 1): void {
    const id = this.store.selectedId();
    if (id === null) return;
    this.apply(moveInOrder(this.store.fields(), this.rtl(), id, delta));
  }

  /** Alt+Up / Alt+Down moves the selected field in the order; true when the key was taken. */
  handleKey(event: KeyboardEvent): boolean {
    if (!this.visible() || !event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) {
      return false;
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return false;
    const target = event.target;
    if (target instanceof Element && target.closest(OWNS_KEYS)) return false;
    if (this.store.selectedId() === null) return false;
    event.preventDefault();
    this.moveSelected(event.key === 'ArrowUp' ? -1 : 1);
    return true;
  }

  private rtl(): boolean {
    return this.context.lang() === LanguageCodeEnum.Arabic;
  }

  private apply(edits: readonly TabOrderEdit[]): void {
    if (edits.length) this.store.patchMany(edits);
  }
}

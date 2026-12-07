import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { FieldDirection, FieldDirectionRef } from '../../../core/enums/field-direction.enum';

let nextId = 0;

/**
 * Multi-line text input; `committed` fires on change, `valueChange` while typing. With `autosize`
 * it grows with its text up to a maximum height. Callers that edit the text around the caret
 * (mentions) use `caret()` and `replace()`.
 */
@Component({
  selector: 'dc-wce-textarea',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.wce-autosize]': 'autosize()' },
  templateUrl: './textarea.component.html',
  styleUrl: './textarea.component.scss',
})
export class Textarea {
  readonly value = input('');
  readonly label = input.required<string>();
  readonly caption = input<string | null>(null);
  readonly rows = input(3);
  readonly dir = input<FieldDirectionRef>(FieldDirection.Auto);
  readonly placeholder = input('');
  readonly testId = input<string | null>(null);
  readonly disabled = input(false);
  readonly maxLength = input<number | null>(null);
  readonly autosize = input(false);
  /** Popup the field controls (mention suggestions), for its combobox state. */
  readonly controls = input<string | null>(null);
  readonly expanded = input<boolean | null>(null);
  readonly valueChange = output<string>();
  readonly committed = output<string>();

  protected readonly id = `ta-${nextId++}`;
  private readonly el = viewChild.required<ElementRef<HTMLTextAreaElement>>('el');

  focus(): void {
    this.el().nativeElement.focus({ preventScroll: true });
  }

  caret(): number {
    return this.el().nativeElement.selectionStart;
  }

  /** Sets the text and puts the caret at `caret`, then reports the new value. */
  replace(value: string, caret: number): void {
    const el = this.el().nativeElement;
    el.value = value;
    el.setSelectionRange(caret, caret);
    this.valueChange.emit(value);
  }

  protected read(e: Event): string {
    return (e.target as HTMLTextAreaElement).value;
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { Icon } from '../icon/icon.component';
import { IconNameRef } from '../icon/icon-name.enum';
import { FieldDirection, FieldDirectionRef } from '../../../core/enums/field-direction.enum';
import { TextFieldType, TextFieldTypeRef } from '../../../core/enums/text-field-type.enum';

let nextId = 0;

/**
 * One-line text input. `label` is the accessible name; `caption` adds a visible label above it.
 * `valueChange` fires while typing, `committed` when the value is confirmed (change event).
 */
@Component({
  selector: 'dc-wce-text-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { '[attr.label]': 'null', '[attr.type]': 'null', '[attr.placeholder]': 'null' },
  templateUrl: './text-field.component.html',
  styleUrl: './text-field.component.scss',
})
export class TextField {
  readonly value = input<string | number>('');
  readonly label = input.required<string>();
  readonly caption = input<string | null>(null);
  readonly placeholder = input('');
  readonly type = input<TextFieldTypeRef>(TextFieldType.Text);
  /** The browser's autofill hint; passwords of documents are not site logins, so they use "off". */
  readonly autocomplete = input<string | null>(null);
  readonly dir = input<FieldDirectionRef>(FieldDirection.Auto);
  readonly testId = input<string | null>(null);
  readonly invalid = input(false);
  readonly describedBy = input<string | null>(null);
  readonly maxLength = input<number | null>(null);
  readonly min = input<number | null>(null);
  readonly max = input<number | null>(null);
  readonly step = input<number | null>(null);
  readonly inputMode = input<string | null>(null);
  readonly icon = input<IconNameRef | null>(null);
  readonly compact = input(false);
  readonly disabled = input(false);
  readonly autofocus = input(false);
  readonly blurred = output<string>();
  readonly valueChange = output<string>();
  readonly committed = output<string>();
  readonly entered = output<string>();
  readonly escaped = output<void>();

  protected readonly id = `tf-${nextId++}`;
  private readonly el = viewChild.required<ElementRef<HTMLInputElement>>('el');

  focus(): void {
    this.el().nativeElement.focus();
  }

  clear(): void {
    this.el().nativeElement.value = '';
  }

  protected read(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }
}

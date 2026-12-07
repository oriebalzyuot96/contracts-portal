import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

let nextId = 0;

/**
 * A list of options as radio buttons (one choice) or checkboxes (several). The value of a
 * multiple list is the chosen options, one per line, in the order of the options.
 */
@Component({
  selector: 'dc-wce-choice-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './choice-list.component.html',
  styleUrl: './choice-list.component.scss',
})
export class ChoiceList {
  readonly options = input.required<string[]>();
  readonly value = input.required<string>();
  readonly label = input.required<string>();
  readonly multiple = input(false);
  readonly changed = output<string>();
  protected readonly name = `choice-${nextId++}`;

  protected picked(o: string): boolean {
    return this.multiple() ? this.value().split('\n').includes(o) : this.value() === o;
  }

  protected toggle(o: string): void {
    if (!this.multiple()) {
      this.changed.emit(o);
      return;
    }
    const chosen = new Set(this.value() ? this.value().split('\n') : []);
    if (chosen.has(o)) chosen.delete(o);
    else chosen.add(o);
    this.changed.emit(this.options().filter((x) => chosen.has(x)).join('\n'));
  }
}

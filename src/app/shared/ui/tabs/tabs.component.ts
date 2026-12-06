import { ChangeDetectionStrategy, Component, ElementRef, inject, input, model } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { TabItem } from './tabs.types';

/** Tab list. The parent renders the panel with id `{idPrefix}-panel` labelled by `{idPrefix}-tab-{id}`. */
@Component({
  selector: 'app-tabs',
  imports: [IconComponent],
  templateUrl: './tabs.component.html',
  styleUrl: './tabs.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TabsComponent<T extends string> {
  readonly tabs = input.required<readonly TabItem<T>[]>();
  readonly active = model.required<T>();
  readonly label = input.required<string>();
  readonly idPrefix = input.required<string>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected onKey(event: KeyboardEvent, index: number): void {
    const rtl = this.host.nativeElement.ownerDocument.documentElement.dir === 'rtl';
    const next = rtl ? 'ArrowLeft' : 'ArrowRight';
    const prev = rtl ? 'ArrowRight' : 'ArrowLeft';
    const tabs = this.tabs();
    let target = -1;
    if (event.key === next) target = (index + 1) % tabs.length;
    else if (event.key === prev) target = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = tabs.length - 1;
    if (target < 0) return;
    event.preventDefault();
    this.active.set(tabs[target].id);
    this.host.nativeElement.querySelectorAll<HTMLButtonElement>('[role="tab"]')[target]?.focus();
  }
}

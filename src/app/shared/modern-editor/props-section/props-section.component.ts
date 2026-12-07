import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { InlineSvgComponent } from '../../components/ui/inline-svg/inline-svg.component';
import { PropsSectionAccordion } from './props-section-accordion.service';

const STORAGE_KEY = 'dc.fieldProps.sections';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readSaved(): Record<string, boolean> {
  try {
    const raw = storage()?.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function save(key: string, open: boolean): void {
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify({ ...readSaved(), [key]: open }));
  } catch {
    /* storage full or blocked: the section simply forgets */
  }
}

let nextId = 0;

/**
 * One titled, collapsible group of the field properties column. Whether it is open is remembered
 * in this browser under its `key`, so every field opens the way the sender left it.
 */
@Component({
  selector: 'dc-props-section',
  imports: [TranslateModule, InlineSvgComponent],
  template: `
    <section class="ps" [class.ps--open]="open()">
      <h3 class="ps-heading">
        <button
          type="button"
          class="ps-toggle"
          [id]="headId"
          [attr.aria-expanded]="open()"
          [attr.aria-controls]="bodyId"
          (click)="toggle()"
        >
          <span class="ps-title">{{ title() | translate }}</span>
          @if (!open() && summary()) {
            <span class="ps-summary" dir="ltr">{{ summary() }}</span>
          }
          <dc-inline-svg
            class="ps-chevron"
            [svgPath]="'/assets/images/icons/mra-chevron-down.svg'"
          />
        </button>
      </h3>
      <div
        class="ps-body"
        role="region"
        [id]="bodyId"
        [attr.aria-labelledby]="headId"
        [hidden]="!open()"
      >
        <ng-content />
      </div>
    </section>
  `,
  // The `title` input is set as a plain attribute in templates, which would also stay on the host
  // as the native tooltip and show the raw translation key over every control in the section.
  host: { class: 'ps-host', '[attr.title]': 'null' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PropsSectionComponent {
  readonly key = input.required<string>();
  /** Translation key of the heading. */
  readonly title = input.required<string>();
  readonly defaultOpen = input(true);
  /** Shown beside the heading while the section is closed. */
  readonly summary = input('');

  protected readonly headId = `ps-head-${++nextId}`;
  protected readonly bodyId = `ps-body-${nextId}`;

  private readonly accordion = inject(PropsSectionAccordion);
  private readonly choice = signal<boolean | null>(null);
  protected readonly open = computed(() => {
    if (this.accordion.enabled()) return this.accordion.opened() === this.key();
    const chosen = this.choice();
    if (chosen !== null) return chosen;
    const saved = readSaved()[this.key()];
    return typeof saved === 'boolean' ? saved : this.defaultOpen();
  });

  protected toggle(): void {
    if (this.accordion.enabled()) {
      this.accordion.opened.set(this.open() ? null : this.key());
      return;
    }
    const next = !this.open();
    this.choice.set(next);
    save(this.key(), next);
  }
}

import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal } from '@angular/core';
import { displayValue, FIELD_META, FieldType, isFilled, SignatureField, Signer } from '../../../../engine/fields';
import { groupBySigner } from '../../../../engine/recipients';
import { EditorSessionService } from '../../../../core/services/editor-session/editor-session.service';
import { FieldsUiService } from '../../../../core/services/fields-ui/fields-ui.service';
import { I18nService } from '../../../../core/services/i18n/i18n.service';
import { FALLBACK_SIGNER_COLOR, FIELD_ICON, FIELD_TYPE_LABEL } from '../../../../shared/constants/field-ui.constants';
import { FieldTypeLabelPipe } from '../../../../shared/pipes/field-type-label.pipe';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../../shared/ui/button/button.component';
import { Chip } from '../../../../shared/ui/chip/chip.component';
import { Dropdown } from '../../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../../shared/ui/dropdown/dropdown.types';
import { Icon } from '../../../../shared/ui/icon/icon.component';
import { Switch } from '../../../../shared/ui/switch/switch.component';
import { TextField } from '../../../../shared/ui/text-field/text-field.component';

/**
 * Every field in reading order, grouped by recipient, with filters (text, recipient, type, required, unfilled), progress,
 * jump-to on click, "select shown", and per-recipient visibility on the pages.
 */
@Component({
  selector: 'dc-wce-fields-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Chip, Dropdown, Icon, Switch, TextField, TranslatePipe, FieldTypeLabelPipe],
  templateUrl: './fields-list.component.html',
  styleUrl: './fields-list.component.scss',
})
export class FieldsList {
  private readonly session = inject(EditorSessionService);
  private readonly ui = inject(FieldsUiService);
  private readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly icons = FIELD_ICON;
  protected readonly query = signal('');
  protected readonly signerFilter = signal('');
  protected readonly typeFilter = signal('');
  protected readonly unfilledOnly = signal(false);
  protected readonly requiredOnly = signal(false);

  protected readonly store = computed(() => {
    this.session.fieldTick();
    return this.session.viewRef()?.store ?? null;
    // The store is the same object after every change: never equal, so readers re-run on each tick.
  }, { equal: () => false });
  protected readonly signers = computed<Signer[]>(() => [...(this.store()?.signers ?? [])]);
  protected readonly signerOptions = computed<DropdownOption[]>(() => [
    { value: '', label: this.i18n.t('WORD_EDITOR_ALL_SIGNERS') },
    ...this.signers().map((s) => ({ value: s.id, label: s.name })),
  ]);
  protected readonly typeOptions: DropdownOption[] = [
    { value: '', label: this.i18n.t('WORD_EDITOR_ALL_TYPES') },
    ...(Object.keys(FIELD_META) as FieldType[]).map((t) => ({ value: t, label: this.i18n.t(FIELD_TYPE_LABEL[t]) })),
  ];
  protected readonly all = computed(() => this.store()?.ordered() ?? []);
  protected readonly shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.all().filter((f) =>
      (!q || `${f.label} ${this.i18n.t(FIELD_TYPE_LABEL[f.type])} ${displayValue(f)}`.toLowerCase().includes(q))
      && (!this.signerFilter() || f.signerId === this.signerFilter())
      && (!this.typeFilter() || f.type === this.typeFilter())
      && (!this.unfilledOnly() || !isFilled(f))
      && (!this.requiredOnly() || f.required));
  });
  protected readonly groups = computed(() => groupBySigner(this.shown(), this.signers()));
  protected readonly progress = computed(() => {
    const list = this.all();
    const done = list.filter(isFilled).length;
    return { done, total: list.length, ratio: list.length ? done / list.length : 0 };
  });

  private readonly shownIndex = computed(() => new Map(this.shown().map((f, i) => [f, i])));

  protected rowIndex(f: SignatureField): number {
    return this.shownIndex().get(f) ?? -1;
  }

  protected color(f: SignatureField): string {
    return this.store()?.signer(f.signerId)?.color ?? FALLBACK_SIGNER_COLOR;
  }

  protected value(f: SignatureField): string {
    return displayValue(f);
  }

  protected filled(f: SignatureField): boolean {
    return isFilled(f);
  }

  protected isSelected(f: SignatureField): boolean {
    return !!this.store()?.selection.has(f.id);
  }

  protected isHidden(s: Signer): boolean {
    return !!this.store()?.hidden.has(s.id);
  }

  protected dimmed(f: SignatureField): boolean {
    return !!this.store()?.hidden.has(f.signerId);
  }

  protected toggleHidden(s: Signer) {
    const view = this.session.view;
    if (!view) return;
    const hidden = view.store.hidden;
    if (hidden.has(s.id)) hidden.delete(s.id);
    else hidden.add(s.id);
    view.refreshFields();
    this.session.refreshFields();
  }

  /** Click jumps to the field; Ctrl, Cmd or Shift adds it to the selection or takes it out. */
  protected open(f: SignatureField, e: MouseEvent) {
    const view = this.session.view;
    if (!view) return;
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    view.selectField(f.id, additive);
    if (additive) return;
    view.revealField(f);
    // On phones the list is a sheet: close it so the field shows.
    this.ui.closeSheet();
  }

  /** Arrow keys move between rows, like a list box. */
  protected onKey(e: KeyboardEvent, index: number) {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const rows = this.host.nativeElement.querySelectorAll<HTMLElement>('[data-testid="field-row"]');
    rows[Math.min(rows.length - 1, Math.max(0, index + step))]?.focus();
  }

  protected selectShown() {
    this.session.view?.setSelection(this.shown().map((f) => f.id));
  }
}

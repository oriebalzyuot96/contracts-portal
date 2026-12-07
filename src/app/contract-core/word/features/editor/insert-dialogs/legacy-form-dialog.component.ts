import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { type LegacyKind, clampLegacyText } from '../../../engine/legacy-form';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { Textarea } from '../../../shared/ui/textarea/textarea.component';
import { LEGACY_KINDS } from './constants/legacy-form-dialog.constants';

/** Legacy form field: a text box, a check box or a drop-down list, inserted or changed at the caret. */
@Component({
  selector: 'dc-wce-legacy-form-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, Dropdown, TextField, Textarea, TranslatePipe],
  templateUrl: './legacy-form-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class LegacyFormDialog {
  readonly closed = output<void>();
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly editing = this.commands.legacyFormNow();

  protected readonly kind = signal<LegacyKind>(this.editing?.kind ?? 'text');
  protected readonly name = signal(this.editing?.name ?? '');
  protected readonly text = signal(this.editing?.text ?? '');
  protected readonly maxLength = signal(this.editing?.maxLength ?? 0);
  protected readonly checked = signal(this.editing?.checked ?? false);
  protected readonly entries = signal((this.editing?.entries ?? []).join('\n'));
  protected readonly selected = signal(this.editing?.selected ?? 0);
  protected readonly isNew = !this.editing;

  protected readonly kindOptions: DropdownOption<LegacyKind>[] = LEGACY_KINDS.map(k => ({
    value: k.kind,
    label: this.i18n.t(k.key as never),
    testId: 'legacy-kind-' + k.kind,
  }));
  protected readonly list = computed(() =>
    this.entries()
      .split('\n')
      .map(e => e.trim())
      .filter(Boolean)
  );
  protected readonly entryOptions = computed<DropdownOption<number>[]>(() =>
    this.list().map((label, value) => ({ value, label, testId: 'legacy-entry-' + value }))
  );
  protected readonly canApply = computed(() => this.kind() !== 'drop' || this.list().length > 0);

  protected setMax(text: string): void {
    const n = parseInt(text, 10);
    this.maxLength.set(Number.isFinite(n) && n > 0 ? Math.min(n, 32767) : 0);
  }

  protected apply(): void {
    if (!this.canApply()) return;
    const spec = {
      kind: this.kind(),
      name: this.name().trim(),
      text: this.text(),
      maxLength: this.maxLength(),
      checked: this.checked(),
      entries: this.list(),
      selected: Math.min(this.selected(), Math.max(this.list().length - 1, 0)),
    };
    this.commands.applyLegacyForm({ ...spec, text: clampLegacyText(spec) }, this.editing);
    this.closed.emit();
  }
}

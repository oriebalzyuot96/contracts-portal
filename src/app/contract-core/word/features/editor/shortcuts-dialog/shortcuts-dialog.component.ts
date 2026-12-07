import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { SHORTCUTS } from '../constants/editor.constants';

/** Every keyboard shortcut with its translated action (Ctrl+/ or the status bar button), searchable. */
@Component({
  selector: 'dc-wce-shortcuts-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dialog, EmptyState, TextField, TranslatePipe],
  templateUrl: './shortcuts-dialog.component.html',
  styleUrl: './shortcuts-dialog.component.scss',
})
export class ShortcutsDialog {
  /** The ways to press one shortcut ("Ctrl+Y / Ctrl+Shift+Z"), each shown as its own keycap. */
  protected alternatives(keys: string): string[] {
    return keys.split(' / ');
  }

  private readonly i18n = inject(I18nService);
  readonly closed = output<void>();
  protected readonly query = signal('');
  /** Shortcuts whose keys or action contain the typed text. */
  protected readonly shortcuts = computed(() => {
    const q = this.query().trim().toLocaleLowerCase();
    return q ? SHORTCUTS.filter((s) => s.keys.toLocaleLowerCase().includes(q) || this.i18n.t(s.label).toLocaleLowerCase().includes(q)) : SHORTCUTS;
  });
}

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { CommandRegistryService } from '../../../core/services/command-registry/command-registry.service';
import type { CommandView } from '../../../core/services/command-registry/models/command-registry.model';
import { COMMAND_GROUP_LABELS } from '../../../core/services/command-registry/constants/command-registry.constants';
import { CommandGroup } from '../../../core/services/command-registry/enums/command-group.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

const GROUP_ORDER: readonly CommandGroup[] = Object.values(CommandGroup);

/**
 * Every keyboard shortcut, grouped and searchable in Arabic and English, with ⌘ for Ctrl on a Mac.
 * Clicking one runs its command. It reads the same command list as the palette and the menus.
 */
@Component({
  selector: 'dc-wce-shortcuts-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EmptyState, Icon, IconButton, TextField, TranslatePipe],
  templateUrl: './shortcuts-panel.component.html',
  styleUrl: './shortcuts-panel.component.scss',
})
export class ShortcutsPanel {
  protected readonly session = inject(EditorSessionService);
  protected readonly registry = inject(CommandRegistryService);
  protected readonly Panel = SidePanel;
  protected readonly query = signal('');
  protected readonly labels = COMMAND_GROUP_LABELS;
  protected readonly mac = this.registry.mac;
  /** Shortcuts matching the search, in their groups; with no search, in list order. */
  protected readonly groups = computed(() => {
    this.session.caretTick();
    const q = this.query();
    const found = this.registry.search(q, c => !!c.keys);
    const list = q.trim() ? found : this.registry.views().filter(v => !!v.command.keys);
    return GROUP_ORDER.map(group => ({
      group,
      items: list.filter(v => v.command.group === group),
    })).filter(g => g.items.length);
  });

  constructor() {
    this.registry.loadOtherLanguage();
  }

  /** The ways to press one shortcut ("Ctrl+Y / Ctrl+Shift+Z"), each shown as its own keycap. */
  protected alternatives(keys: string): string[] {
    return keys.split(' / ');
  }

  protected runnable(v: CommandView): boolean {
    return !!v.command.run && v.command.enabled?.() !== false;
  }

  protected run(v: CommandView): void {
    if (this.runnable(v)) this.registry.run(v.id);
  }
}

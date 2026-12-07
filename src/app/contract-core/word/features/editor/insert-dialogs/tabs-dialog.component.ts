import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { TabStop } from '../../../engine/styles.types';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { IconName } from '../../../shared/ui/icon/icon-name.enum';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

const TWIPS_PER_CM = 1440 / 2.54;
const round = (cm: number) => Math.round(cm * 100) / 100;

/**
 * Tabs: the tab stops of the selected paragraphs with their alignment and leader (dots, dashes,
 * underscores for a table-of-contents look), and the default tab stop of the document.
 */
@Component({
  selector: 'dc-wce-tabs-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, IconButton, TextField, TranslatePipe],
  templateUrl: './tabs-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class TabsDialog {
  protected readonly Icon = IconName;
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  private readonly editor = this.session.editor!;
  protected readonly stops = signal<TabStop[]>(this.editor.paragraphTabs().map(s => ({ ...s })));
  protected readonly position = signal('');
  protected readonly align = signal('left');
  protected readonly leader = signal('none');
  protected readonly defaultTab = signal(round(this.editor.defaultTabTwips() / TWIPS_PER_CM));
  private readonly initialDefault = this.defaultTab();

  protected readonly alignOptions: DropdownOption<string>[] = [
    { value: 'left', label: this.t('WORD_EDITOR_TABS_LEFT'), testId: 'tab-align-left' },
    { value: 'center', label: this.t('WORD_EDITOR_TABS_CENTER'), testId: 'tab-align-center' },
    { value: 'right', label: this.t('WORD_EDITOR_TABS_RIGHT'), testId: 'tab-align-right' },
    { value: 'decimal', label: this.t('WORD_EDITOR_TABS_DECIMAL'), testId: 'tab-align-decimal' },
  ];
  protected readonly leaderOptions: DropdownOption<string>[] = [
    { value: 'none', label: this.t('WORD_EDITOR_TABS_LEADER_NONE'), testId: 'tab-leader-none' },
    { value: 'dot', label: this.t('WORD_EDITOR_TABS_LEADER_DOT'), testId: 'tab-leader-dot' },
    { value: 'hyphen', label: this.t('WORD_EDITOR_TABS_LEADER_HYPHEN'), testId: 'tab-leader-hyphen' },
    { value: 'underscore', label: this.t('WORD_EDITOR_TABS_LEADER_UNDERSCORE'), testId: 'tab-leader-underscore' },
  ];

  protected readonly draftTwips = computed(() => {
    const cm = parseFloat(this.position().replace(',', '.'));
    return Number.isFinite(cm) && cm >= 0 ? Math.round(cm * TWIPS_PER_CM) : null;
  });
  protected readonly defaultTwips = computed(() => {
    const cm = this.defaultTab();
    return Number.isFinite(cm) && cm > 0 ? Math.round(cm * TWIPS_PER_CM) : null;
  });
  protected readonly changed = computed(
    () =>
      JSON.stringify(this.stops()) !== JSON.stringify(this.editor.paragraphTabs()) ||
      this.defaultTab() !== this.initialDefault
  );

  protected label(stop: TabStop): string {
    const align = this.alignOptions.find(o => o.value === stop.val)?.label ?? stop.val;
    const leader = this.leaderOptions.find(o => o.value === (stop.leader || 'none'))?.label ?? '';
    return `${round(stop.pos / TWIPS_PER_CM)} cm, ${align}, ${leader}`;
  }

  protected setStop(): void {
    const pos = this.draftTwips();
    if (pos === null) return;
    const stop: TabStop = { pos, val: this.align(), leader: this.leader() };
    this.stops.update(list => [...list.filter(s => s.pos !== pos), stop].sort((a, b) => a.pos - b.pos));
    this.position.set('');
  }

  protected remove(pos: number): void {
    this.stops.update(list => list.filter(s => s.pos !== pos));
  }

  protected clearAll(): void {
    this.stops.set([]);
  }

  protected setDefault(text: string): void {
    const cm = parseFloat(text.replace(',', '.'));
    this.defaultTab.set(Number.isFinite(cm) ? cm : NaN);
  }

  protected apply(): void {
    if (this.defaultTwips() === null) return;
    this.commands.applyTabs(this.stops(), this.defaultTwips()!);
    this.closed.emit();
  }
}

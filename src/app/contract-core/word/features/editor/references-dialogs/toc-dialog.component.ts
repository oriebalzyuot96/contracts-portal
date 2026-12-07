import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ReferencesService } from '../../../core/services/references/references.service';
import { DEFAULT_TOC, MAX_TOC_LEVELS, TocLeader } from '../../../engine/toc';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Switch } from '../../../shared/ui/switch/switch.component';

/**
 * Word's Custom Table of Contents: heading levels, page numbers and the leader before them. It opens
 * on the options of the document's table when there is one, and then changes that table.
 */
@Component({
  selector: 'dc-wce-toc-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, Switch, TranslatePipe],
  styleUrl: '../insert-dialogs/insert-dialogs.scss',
  templateUrl: './toc-dialog.component.html',
})
export class TocDialog {
  readonly closed = output<void>();
  private readonly references = inject(ReferencesService);
  private readonly i18n = inject(I18nService);
  private readonly current = inject(EditorSessionService).editor?.tocOptions() ?? null;
  protected readonly existing = !!this.current;
  protected readonly levels = signal(String((this.current ?? DEFAULT_TOC).levels));
  protected readonly pageNumbers = signal((this.current ?? DEFAULT_TOC).pageNumbers);
  protected readonly leader = signal<string>((this.current ?? DEFAULT_TOC).leader);
  protected readonly levelOptions: DropdownOption[] = Array.from(
    { length: MAX_TOC_LEVELS },
    (_, i) => ({ value: String(i + 1), label: String(i + 1), testId: `toc-levels-${i + 1}` })
  );
  protected readonly leaderOptions: DropdownOption[] = [
    [TocLeader.Dot, 'WORD_EDITOR_TABS_LEADER_DOT'] as const,
    [TocLeader.Dash, 'WORD_EDITOR_TABS_LEADER_HYPHEN'] as const,
    [TocLeader.Line, 'WORD_EDITOR_TABS_LEADER_UNDERSCORE'] as const,
    [TocLeader.None, 'WORD_EDITOR_TABS_LEADER_NONE'] as const,
  ].map(([value, key]) => ({
    value,
    label: this.i18n.t(key),
    testId: `toc-leader-${value}`,
  }));

  protected apply() {
    this.references.applyToc({
      levels: +this.levels(),
      pageNumbers: this.pageNumbers(),
      leader: this.leader() as TocLeader,
    });
    this.closed.emit();
  }
}

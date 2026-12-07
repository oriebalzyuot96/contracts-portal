import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { CommandRegistryService } from '../../../../core/services/command-registry/command-registry.service';
import { EditorSessionService } from '../../../../core/services/editor-session/editor-session.service';
import { FeedbackService } from '../../../../core/services/feedback/feedback.service';
import { I18nService } from '../../../../core/services/i18n/i18n.service';
import { StylesService } from '../../../../core/services/styles/styles.service';
import { SidePanel } from '../../../../core/enums/side-panel.enum';
import { Dropdown } from '../../../../shared/ui/dropdown/dropdown.component';
import { IconButton } from '../../../../shared/ui/icon-button/icon-button.component';
import { runSelectSimilar, selectMenuOptions } from '../../select-similar';

/** The toolbar's Editing group: Find and Replace, and Word's Select menu. */
@Component({
  selector: 'dc-wce-toolbar-editing-tools',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Dropdown, IconButton],
  templateUrl: './toolbar-editing-tools.component.html',
  styleUrls: ['../toolbar-controls.scss', './toolbar-editing-tools.component.scss'],
})
export class ToolbarEditingTools {
  protected readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly styles = inject(StylesService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);
  protected readonly Panel = SidePanel;
  protected readonly findTip = inject(CommandRegistryService).tip('find', this.t('WORD_EDITOR_FIND_REPLACE'));
  protected readonly selectOptions = computed(() => selectMenuOptions(this.session, this.t, ''));

  protected selectSimilar(kind: string) {
    runSelectSimilar(this.session, this.feedback, this.styles, kind);
  }
}

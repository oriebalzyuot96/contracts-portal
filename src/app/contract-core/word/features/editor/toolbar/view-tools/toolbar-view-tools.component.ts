import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PageDecor } from '../../../../core/enums/editor-action.enum';
import { PagePreset } from '../../../../core/enums/page-preset.enum';
import { SidePanel } from '../../../../core/enums/side-panel.enum';
import { ViewAction } from '../../../../core/enums/view-action.enum';
import { EditorCommandsService } from '../../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../../core/services/i18n/i18n.service';
import { DOC_VIEWS, DocView } from '../../../../engine/view-modes';
import { Dropdown } from '../../../../shared/ui/dropdown/dropdown.component';
import { IconButton } from '../../../../shared/ui/icon-button/icon-button.component';
import { viewOptions } from '../../editor-menu.options';
import { OutlineView } from '../../outline-view/outline-view.component';
import { ZoomDialog } from '../../zoom-dialog/zoom-dialog.component';

/**
 * The toolbar's View group: read mode, and Word's View menu (layouts and outline view, zoom, page
 * movement, the ruler and gridlines, the Navigation pane, split window and the document properties).
 * It also shows what the menu opens: the Zoom dialog and outline view.
 */
@Component({
  selector: 'dc-wce-toolbar-view-tools',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Dropdown, IconButton, OutlineView, ZoomDialog],
  templateUrl: './toolbar-view-tools.component.html',
  styleUrl: './toolbar-view-tools.component.scss',
})
export class ToolbarViewTools {
  protected readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  protected readonly view = this.session.viewing;

  /** The menu's items; several read as their opposite while their choice is on. */
  protected readonly options = computed(() => {
    this.session.splitTick();
    const prefs = this.session.viewPrefs();
    return viewOptions(
      this.i18n.t.bind(this.i18n),
      this.session.splitOpen,
      prefs.tight,
      this.session.textBounds(),
      this.session.fieldShading(),
      prefs
    );
  });

  protected pick(value: string): void {
    const s = this.session;
    if (value === 'read') s.enterReading();
    else if (value === 'focus') s.toggleFocus(true);
    else if (value === 'split') s.toggleSplit();
    else if (value === 'tight') s.toggleTightPages();
    else if (value === 'bounds') s.toggleTextBounds();
    else if (value === 'fields') s.toggleFieldShading();
    else if (value === ViewAction.Outline) this.view.toggleOutline(true);
    else if (value === ViewAction.Zoom100) s.setZoom(1);
    else if (value === ViewAction.Zoom) this.view.zoomDialog.set(true);
    else if (value === ViewAction.Movement) this.view.setSideToSide(!s.viewPrefs().sideToSide);
    else if (value === ViewAction.Ruler) this.view.toggleDecor(PageDecor.Rulers);
    else if (value === ViewAction.Gridlines) this.view.toggleDecor(PageDecor.Grid);
    else if (value === ViewAction.Navigation) s.openSide(SidePanel.Outline);
    else if (value === ViewAction.Properties) this.commands.openProperties();
    else if (DOC_VIEWS.includes(value as DocView)) s.setDocView(value as DocView);
    else s.setPagePreset(value as PagePreset);
  }

  protected closeZoom(): void {
    this.view.zoomDialog.set(false);
    this.session.focus();
  }
}

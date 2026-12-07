import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconButton } from '../../shared/ui/icon-button/icon-button.component';
import { Dropdown } from '../../shared/ui/dropdown/dropdown.component';
import { zoomOptions } from '../../features/editor/editor.options';
import { EditorSessionService } from '../../core/services/editor-session/editor-session.service';
import { CommandRegistryService } from '../../core/services/command-registry/command-registry.service';
import { CommandId } from '../../core/services/command-registry/enums/command-id.enum';
import { I18nService } from '../../core/services/i18n/i18n.service';
import { SidePanel } from '../../core/enums/side-panel.enum';
import { PageDecor } from '../../core/enums/editor-action.enum';

/** The contract editor's status bar: page thumbnails and count, page decor, zoom, full screen and shortcuts. */
@Component({
  selector: 'dc-wce-contract-footer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconButton, Dropdown],
  templateUrl: './contract-footer.component.html',
  styleUrl: './contract-footer.component.scss',
})
export class ContractFooter {
  protected readonly session = inject(EditorSessionService);
  protected readonly registry = inject(CommandRegistryService);
  private readonly texts = inject(I18nService);
  protected readonly CommandId = CommandId;
  protected readonly Panel = SidePanel;
  protected readonly PageDecor = PageDecor;
  protected readonly tableResize = computed(() => this.session.viewPrefs().tableResize);
  protected readonly zoomOptions = zoomOptions(this.texts.t.bind(this.texts));
  protected readonly zoomMin = 30;
  protected readonly zoomMax = 300;

  readonly thumbsOpen = input(false);
  readonly showGrid = input(false);
  readonly showRulers = input(false);
  readonly showMarks = input(false);
  readonly snapOn = input(true);

  readonly thumbs = output<void>();
  readonly grid = output<void>();
  readonly rulers = output<void>();
  readonly marks = output<void>();
  readonly snap = output<void>();
  readonly fitWidth = output<void>();
  readonly fullscreen = output<void>();

  protected zoomTo(event: Event): void {
    this.session.setZoom(Number((event.target as HTMLInputElement).value) / 100);
  }
}

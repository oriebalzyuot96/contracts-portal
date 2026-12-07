import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { CommandRegistryService } from '../../../core/services/command-registry/command-registry.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';

/** Help and About: what the editor is, where its shortcuts and commands are, and where the document stays. */
@Component({
  selector: 'dc-wce-about-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, TranslatePipe],
  templateUrl: './about-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class AboutDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly registry = inject(CommandRegistryService);

  protected readonly tips = [
    'WORD_EDITOR_ABOUT_TIP_PALETTE',
    'WORD_EDITOR_ABOUT_TIP_SHORTCUTS',
    'WORD_EDITOR_ABOUT_TIP_LOCAL',
    'WORD_EDITOR_ABOUT_TIP_LANGUAGES',
  ] as const;

  protected openShortcuts(): void {
    this.closed.emit();
    if (this.session.side() !== SidePanel.Shortcuts) this.session.toggleSide(SidePanel.Shortcuts);
  }

  protected openPalette(): void {
    this.closed.emit();
    this.registry.paletteOpen.set(true);
  }
}

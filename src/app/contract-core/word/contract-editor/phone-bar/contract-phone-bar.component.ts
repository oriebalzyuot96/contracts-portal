import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../shared/ui/button/button.component';
import { IconButton } from '../../shared/ui/icon-button/icon-button.component';
import { BottomSheet } from '../../shared/ui/bottom-sheet/bottom-sheet.component';
import { Toolbar } from '../../features/editor/toolbar/toolbar.component';
import { EditorSessionService } from '../../core/services/editor-session/editor-session.service';
import { EditorCommandsService } from '../../core/services/editor-commands/editor-commands.service';
import { CommandRegistryService } from '../../core/services/command-registry/command-registry.service';
import { CommentLayoutService } from '../../core/services/comment-layout/comment-layout.service';
import { ListKind } from '../../core/enums/editor-action.enum';
import { PhoneSheet } from '../../core/enums/phone-sheet.enum';
import { SidePanel } from '../../core/enums/side-panel.enum';
import { TranslationKey } from '../../core/i18n/translation-key';
import { keepEditorFocus } from '../../core/utils/focus.util';
import { CONTRACT_EDITOR } from '../contract-editor.token';

const SHEET_LABELS: Record<PhoneSheet, TranslationKey> = {
  [PhoneSheet.Format]: 'WORD_EDITOR_PHONE_TEXT_FORMAT',
  [PhoneSheet.Insert]: 'WORD_EDITOR_INSERT',
  [PhoneSheet.More]: 'WORD_EDITOR_PHONE_MORE',
  [PhoneSheet.File]: 'WORD_EDITOR_PHONE_FILE_ACTIONS',
};

/** A pick in these runs a command and is done; the person goes back to the page. */
const DONE_ON = '[role="option"], .wce-icon-btn';
/** These open a file chooser or a colour picker that lives inside the sheet, so it stays open. */
const KEEP_OPEN_IN = 'dc-wce-file-button, dc-wce-color-button, .wce-dd-trigger';

/**
 * The contract editor's toolbar on phones: one row with undo, redo, bold, italic, underline and
 * bullets, then text format, insert and more, each a titled sheet over the page. The sheets reuse
 * the full toolbar's groups, and the more sheet also opens the side panels and the command palette.
 */
@Component({
  selector: 'dc-wce-contract-phone-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Button, IconButton, BottomSheet, Toolbar],
  templateUrl: './contract-phone-bar.component.html',
  styleUrl: './contract-phone-bar.component.scss',
})
export class ContractPhoneBar {
  protected readonly session = inject(EditorSessionService);
  protected readonly commands = inject(EditorCommandsService);
  protected readonly registry = inject(CommandRegistryService);
  private readonly comments = inject(CommentLayoutService);
  protected readonly host = inject(CONTRACT_EDITOR);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly Sheet = PhoneSheet;
  protected readonly ListKind = ListKind;
  protected readonly keepFocus = keepEditorFocus;
  readonly sheet = signal<PhoneSheet | null>(null);
  protected readonly sheetLabel = computed(() => {
    const s = this.sheet();
    return s ? SHEET_LABELS[s] : null;
  });
  protected readonly bold = computed(() => this.session.fmt().bold);
  protected readonly italic = computed(() => this.session.fmt().italic);
  protected readonly underline = computed(() => this.session.fmt().underline);
  protected readonly bullet = computed(() => this.session.fmt().bullet);

  toggle(sheet: PhoneSheet): void {
    this.sheet.set(this.sheet() === sheet ? null : sheet);
  }

  close(): void {
    this.sheet.set(null);
  }

  /** Closes the sheet after a command that is complete in one tap. */
  protected onSheetClick(event: Event): void {
    if (this.sheet() === PhoneSheet.Format) return;
    const target = event.target;
    if (!(target instanceof Element) || target.closest(KEEP_OPEN_IN)) return;
    if (target.closest(DONE_ON)) this.close();
  }

  openPanel(panel: SidePanel): void {
    this.focusMore();
    this.close();
    if (this.session.side() === panel) return;
    this.host.openTab(panel);
  }

  openPalette(): void {
    this.focusMore();
    this.close();
    this.registry.paletteOpen.set(true);
  }

  protected comment(): void {
    this.close();
    this.comments.start();
  }

  /** The panel or palette that replaces the sheet hands focus back to the more button when it closes. */
  private focusMore(): void {
    this.el.nativeElement
      .querySelector<HTMLElement>('[data-testid="phone-more"]')
      ?.focus({ preventScroll: true });
  }
}

import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, output, signal, untracked } from '@angular/core';
import { FileActionsService } from '../../../core/services/file-actions/file-actions.service';
import { TranslationKey } from '../../../core/i18n/translation-key';
import { IconNameRef } from '../../../shared/ui/icon/icon-name.enum';
import { ZOOM_FIT } from '../../../core/services/editor-session/constants/editor-session-types.constants';
import { PageDecor } from '../../../core/enums/editor-action.enum';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { TranslatePipe } from '@ngx-translate/core';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { Button } from '../../../shared/ui/button/button.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { MODES } from '../constants/editor.constants';
import { zoomOptions } from '../editor.options';

const ZOOM_STEP = 0.1;
/** The range the view's zoom keeps to (30 % to 300 %). */
const ZOOM_MIN_PERCENT = 30;
const ZOOM_MAX_PERCENT = 300;

/** Page position, counts, page decorations and zoom. */
@Component({
  selector: 'dc-wce-status-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dropdown, Icon, IconButton, TextField, TranslatePipe],
  templateUrl: './status-bar.component.html',
  styleUrl: './status-bar.component.scss',
})
export class StatusBar {
  protected readonly session = inject(EditorSessionService);
  protected readonly files = inject(FileActionsService);
  protected readonly commands = inject(EditorCommandsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly i18n = inject(I18nService);
  readonly thumbsOpen = input(false);
  readonly thumbsToggled = output<void>();
  readonly countRequested = output<void>();
  /** Opens the keyboard shortcuts help. */
  readonly shortcutsRequested = output<void>();

  protected readonly PageDecor = PageDecor;
  protected readonly zoomStepSize = ZOOM_STEP;
  protected readonly zoomOptions = zoomOptions(this.i18n.t.bind(this.i18n));
  protected readonly grid = computed(() => this.session.viewPrefs().grid);
  protected readonly rulers = computed(() => this.session.viewPrefs().rulers);
  protected readonly tableResize = computed(() => this.session.viewPrefs().tableResize);
  protected readonly marks = this.session.viewing.marks;
  protected readonly snapOn = signal(true);

  /** Saved, unsaved or saving, with the time of the last save in this session. */
  protected readonly save = computed((): { key: TranslationKey; icon: IconNameRef; state: string; time: string } => {
    const at = this.session.savedAt();
    const time = at ? new Date(at).toLocaleTimeString(this.i18n.locale, { hour: '2-digit', minute: '2-digit' }) : '';
    if (this.files.saving()) return { key: 'WORD_EDITOR_SAVE_STATE_SAVING', icon: 'save', state: 'saving', time };
    if (this.session.dirty()) return { key: 'WORD_EDITOR_SAVE_STATE_UNSAVED', icon: 'pen', state: 'unsaved', time };
    return { key: at ? 'WORD_EDITOR_SAVE_STATE_SAVED_AT' : 'WORD_EDITOR_SAVE_STATE_SAVED', icon: 'check', state: 'saved', time };
  });
  protected readonly mode = computed(() => MODES.find((m) => m.id === this.session.mode()) ?? MODES[0]);

  constructor() {
    // Ctrl+G: the page box takes the keyboard, with its number selected.
    effect(() => {
      if (!this.session.goToPageRequest()) return;
      const box = this.host.nativeElement.querySelector<HTMLInputElement>('[data-testid="page-input"]');
      box?.focus();
      box?.select();
    });
    // A new document builds a new page view, which starts snapping.
    effect(() => {
      if (this.session.ready())
        untracked(() => {
          if (this.session.view) this.session.view.snapping = this.snapOn();
        });
    });
  }

  protected goToPage(page: string) {
    this.session.view?.scrollToPage(+page);
  }

  protected fitWidth() {
    this.session.setZoom(ZOOM_FIT);
  }

  protected toggleDecor(decor: PageDecor) {
    this.session.viewing.toggleDecor(decor);
  }

  /** Words in the selection, 0 when nothing is selected. */
  protected readonly selectedWords = computed(() => {
    this.session.caretTick();
    const ed = this.session.editor;
    if (!ed || ed.collapsed) return 0;
    return ed.stats(true).words;
  });

  protected readonly zoomMin = ZOOM_MIN_PERCENT;
  protected readonly zoomMax = ZOOM_MAX_PERCENT;
  protected readonly zoomStepPercent = 5;

  protected zoomTo(event: Event) {
    this.session.setZoom(Number((event.target as HTMLInputElement).value) / 100);
  }

  protected toggleOvertype() {
    this.session.overtype.set(this.session.view?.toggleOvertype() ?? false);
  }

  protected toggleSnap() {
    this.snapOn.update((v) => !v);
    if (this.session.view) this.session.view.snapping = this.snapOn();
  }

  protected fullscreen() {
    void this.host.nativeElement.closest<HTMLElement>('.wce-root')?.requestFullscreen?.();
  }
}

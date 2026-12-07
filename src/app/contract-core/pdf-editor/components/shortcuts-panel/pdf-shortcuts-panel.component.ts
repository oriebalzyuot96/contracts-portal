import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  output,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslateModule } from '@ngx-translate/core';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { isMacPlatform, shortcutGroups } from '../../pdf-shortcuts';

/** Words shown in place of a key, for mouse actions. */
const MOUSE_WORDS: Record<string, string> = {
  click: 'PDF_EDITOR_KEY_CLICK',
  drag: 'PDF_EDITOR_KEY_DRAG',
  'double-click': 'PDF_EDITOR_KEY_DOUBLE_CLICK',
};

const GROUP_ICONS: Record<string, string> = {
  PDF_EDITOR_SHORTCUTS_VIEW: 'zoom_in',
  PDF_EDITOR_SHORTCUTS_SELECT: 'select_all',
  PDF_EDITOR_SHORTCUTS_EDIT: 'edit',
  PDF_EDITOR_SHORTCUTS_DRAG: 'mouse',
};

/** Every keyboard shortcut of the field editor in one place, opened with "?" or from the menu. */
@Component({
  selector: 'dc-pdf-shortcuts-panel',
  imports: [TranslateModule, MatIconModule],
  templateUrl: './pdf-shortcuts-panel.component.html',
  styleUrl: './pdf-shortcuts-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfShortcutsPanelComponent {
  protected readonly context = inject(PdfEditorContext);
  /** Asks the editor to take the focus back once the panel closes. */
  readonly closed = output<void>();
  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeButton');
  private readonly mac = isMacPlatform();

  protected readonly groups = computed(() => shortcutGroups(this.context.features(), this.mac));

  constructor() {
    afterRenderEffect(() => {
      if (this.context.shortcutsOpen()) this.closeButton()?.nativeElement.focus();
    });
  }

  protected icon(title: string): string {
    return GROUP_ICONS[title] ?? 'keyboard';
  }

  protected mouse(key: string): string | null {
    return MOUSE_WORDS[key] ?? null;
  }

  protected isArrow(key: string): boolean {
    return '←↑→↓'.includes(key) && key.length === 1;
  }

  protected close(): void {
    if (!this.context.shortcutsOpen()) return;
    this.context.shortcutsOpen.set(false);
    this.closed.emit();
  }

  /** Escape closes; Tab stays inside the panel, whose only control is the close button. */
  protected onKey(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      if (event.key === 'Escape') this.close();
      else this.closeButton()?.nativeElement.focus();
    }
  }
}

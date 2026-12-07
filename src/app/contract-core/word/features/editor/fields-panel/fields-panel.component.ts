import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input } from '@angular/core';
import { FieldsTab } from '../../../core/enums/fields-tab.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { FieldsUiService } from '../../../core/services/fields-ui/fields-ui.service';
import { TranslationKey } from '../../../core/i18n/translation-key';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { FieldsList } from './fields-list/fields-list.component';
import { FieldInspector } from './inspector/field-inspector.component';
import { FieldPalette } from './palette/field-palette.component';

/** Tabs of the fields panel with their labels and test ids. */
const TABS: readonly { id: FieldsTab; label: TranslationKey; testId: string }[] = [
  { id: FieldsTab.Palette, label: 'WORD_EDITOR_PALETTE', testId: 'tab-palette' },
  { id: FieldsTab.Inspector, label: 'WORD_EDITOR_INSPECTOR', testId: 'tab-inspector' },
  { id: FieldsTab.List, label: 'WORD_EDITOR_FIELDS', testId: 'tab-list' },
];

/**
 * The fields panel: add fields, the selected field's settings, and the list of every field.
 * As a phone sheet it shows one tab without the tab bar.
 */
@Component({
  selector: 'dc-wce-fields-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, FieldPalette, FieldInspector, FieldsList, TranslatePipe],
  templateUrl: './fields-panel.component.html',
  styleUrl: './fields-panel.component.scss',
})
export class FieldsPanel {
  private readonly session = inject(EditorSessionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly ui = inject(FieldsUiService);
  /** The tab a phone sheet shows; null for the side panel with its tab bar. */
  readonly sheet = input<FieldsTab | null>(null);

  protected readonly Tab = FieldsTab;
  protected readonly tabs = TABS;
  protected readonly current = computed(() => this.sheet() ?? this.ui.tab());
  protected readonly count = computed(() => {
    this.session.fieldTick();
    return this.session.viewRef()?.store.selection.size ?? 0;
  });

  /** Arrow keys, Home and End move between tabs and open them. */
  protected onTabKey(e: KeyboardEvent, i: number) {
    const rtl = getComputedStyle(this.host.nativeElement).direction === 'rtl';
    const n = this.tabs.length;
    const moves: Record<string, number> = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, Home: -i, End: n - 1 - i };
    if (!(e.key in moves)) return;
    e.preventDefault();
    const next = (i + moves[e.key] + n) % n;
    this.ui.tab.set(this.tabs[next].id);
    this.host.nativeElement.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }
}

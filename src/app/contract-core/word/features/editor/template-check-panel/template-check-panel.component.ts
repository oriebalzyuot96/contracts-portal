import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { TranslationKey } from '../../../core/i18n/translation-key';
import { ContractToolsService } from '../../../core/services/contract-tools/contract-tools.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { TemplateIssue, TemplateRule } from '../../../engine/template-check';
import { Button } from '../../../shared/ui/button/button.component';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Severity } from '../../../engine/template-check.enum';

const TITLES: Record<TemplateRule, TranslationKey> = {
  unclosedRepeat: 'WORD_EDITOR_CHECK_UNCLOSED_REPEAT',
  strayClose: 'WORD_EDITOR_CHECK_STRAY_CLOSE',
  strayMark: 'WORD_EDITOR_CHECK_STRAY_MARK',
  unknownKey: 'WORD_EDITOR_CHECK_UNKNOWN_KEY',
  brokenRef: 'WORD_EDITOR_CHECK_BROKEN_REF',
  numberDuplicate: 'WORD_EDITOR_CHECK_NUMBER_DUPLICATE',
  numberSkip: 'WORD_EDITOR_CHECK_NUMBER_SKIP',
  emptyHeading: 'WORD_EDITOR_CHECK_EMPTY_HEADING',
  signatureMissing: 'WORD_EDITOR_CHECK_SIGNATURE_MISSING',
  unusedTerm: 'WORD_EDITOR_CHECK_UNUSED_TERM',
};

/**
 * The template check before saving: placeholder marks, keys, cross-references, clause numbers,
 * headings, signature fields and defined terms, errors first. It runs again a moment after each
 * change (with the document stats), and the Check button runs it at once.
 */
@Component({
  selector: 'dc-wce-template-check-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, EmptyState, Icon, IconButton, TranslatePipe],
  templateUrl: './template-check-panel.component.html',
  styleUrls: [
    '../accessibility-panel/accessibility-panel.component.scss',
    './template-check-panel.component.scss',
  ],
})
export class TemplateCheckPanel {
  protected readonly session = inject(EditorSessionService);
  protected readonly tools = inject(ContractToolsService);
  protected readonly Panel = SidePanel;
  protected readonly titles = TITLES;
  protected readonly issues = computed(() => {
    // A repeat of the same rule at the same place is numbered, so a row keeps its key when an issue before it is fixed.
    const seen = new Map<string, number>();
    return this.tools.issues().map(issue => {
      const base = `${issue.rule}:${issue.pid ?? ''}:${issue.start}`;
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      return { ...issue, key: `${base}:${n}` };
    });
  });
  protected readonly errors = computed(
    () => this.issues().filter(i => i.severity === Severity.Error).length
  );

  protected recheck() {
    this.session.stats.set({ ...(this.session.editor?.stats() ?? this.session.stats()) });
  }

  protected go(i: TemplateIssue) {
    this.tools.goTo(i);
  }
}

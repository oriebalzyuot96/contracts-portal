import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { A11yIssue, A11yRule, checkAccessibility } from '../../../engine/accessibility';
import { applyStyle } from '../../../engine/style-edit';
import { Button } from '../../../shared/ui/button/button.component';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import type { RuleText } from './models/accessibility-panel.model';

const RULES: Record<A11yRule, RuleText> = {
  title: { title: 'WORD_EDITOR_A11Y_TITLE', hint: 'WORD_EDITOR_A11Y_TITLE_HINT', fix: null },
  altText: {
    title: 'WORD_EDITOR_A11Y_ALT',
    hint: 'WORD_EDITOR_A11Y_ALT_HINT',
    fix: 'WORD_EDITOR_A11Y_ALT_FIX',
  },
  emptyHeading: {
    title: 'WORD_EDITOR_A11Y_EMPTY_HEADING',
    hint: 'WORD_EDITOR_A11Y_EMPTY_HEADING_HINT',
    fix: 'WORD_EDITOR_A11Y_EMPTY_HEADING_FIX',
  },
  headingSkip: {
    title: 'WORD_EDITOR_A11Y_HEADING_SKIP',
    hint: 'WORD_EDITOR_A11Y_HEADING_SKIP_HINT',
    fix: 'WORD_EDITOR_A11Y_HEADING_SKIP_FIX',
  },
  tableHeader: {
    title: 'WORD_EDITOR_A11Y_TABLE_HEADER',
    hint: 'WORD_EDITOR_A11Y_TABLE_HEADER_HINT',
    fix: 'WORD_EDITOR_A11Y_TABLE_HEADER_FIX',
  },
  contrast: {
    title: 'WORD_EDITOR_A11Y_CONTRAST',
    hint: 'WORD_EDITOR_A11Y_CONTRAST_HINT',
    fix: null,
  },
  rawLink: {
    title: 'WORD_EDITOR_A11Y_RAW_LINK',
    hint: 'WORD_EDITOR_A11Y_RAW_LINK_HINT',
    fix: null,
  },
  vagueLink: {
    title: 'WORD_EDITOR_A11Y_VAGUE_LINK',
    hint: 'WORD_EDITOR_A11Y_VAGUE_LINK_HINT',
    fix: null,
  },
};

/**
 * Word's Accessibility Checker: the document's issues, rebuilt a moment after each change (with
 * the word count), each with Go to and, where one exists, a quick fix.
 */
@Component({
  selector: 'dc-wce-accessibility-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, EmptyState, Icon, IconButton, TextField, TranslatePipe],
  templateUrl: './accessibility-panel.component.html',
  styleUrl: './accessibility-panel.component.scss',
})
export class AccessibilityPanel {
  protected readonly session = inject(EditorSessionService);
  protected readonly Panel = SidePanel;
  protected readonly rules = RULES;
  protected readonly titleDraft = signal('');

  protected readonly issues = computed(() => {
    this.session.stats();
    this.session.pageCount();
    this.session.dirty();
    const ed = this.session.editor;
    if (!ed) return [];
    // A repeat of the same rule on the same paragraph or object is numbered, so a row keeps its
    // key when an issue before it is fixed.
    const seen = new Map<string, number>();
    return checkAccessibility(ed).map(issue => {
      const base = `${issue.rule}:${issue.pid ?? ''}:${issue.object?.index ?? ''}`;
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      return { ...issue, key: `${base}:${n}` };
    });
  });

  protected params(i: A11yIssue): Record<string, unknown> {
    return { from: i.from, to: i.to, next: (i.from ?? 0) + 1, ratio: i.ratio, text: i.text };
  }

  protected go(i: A11yIssue) {
    const { editor, view } = this.session;
    if (!editor || !view || i.pid === null) return;
    if (editor.story) view.exitStory();
    if (i.object) view.selectObject(i.object);
    view.revealAtTop(editor.para(i.pid));
  }

  protected fix(i: A11yIssue) {
    const { editor, view } = this.session;
    if (!editor || !view || this.session.refuseReadOnly()) return;
    if (i.rule === A11yRule.AltText && i.object) {
      this.go(i);
      return this.session.pictureDialog.set(i.object);
    }
    if (i.rule === A11yRule.TableHeader && i.tableId !== undefined)
      return this.session.run(e => e.setHeaderRow(i.tableId!));
    if ((i.rule === A11yRule.HeadingSkip || i.rule === A11yRule.EmptyHeading) && i.pid !== null) {
      const pid = i.pid;
      this.session.run(e => {
        e.setSelection({ pid, off: 0 });
        applyStyle(
          e,
          i.rule === A11yRule.HeadingSkip
            ? `Heading${(i.from ?? 0) + 1}`
            : (e.doc.styles.paragraphStyleId(null) ?? 'Normal')
        );
      });
    }
  }

  protected saveTitle() {
    const title = this.titleDraft().trim();
    if (!title || this.session.refuseReadOnly()) return;
    this.session.run(e => e.setTitle(title));
    this.titleDraft.set('');
  }
}

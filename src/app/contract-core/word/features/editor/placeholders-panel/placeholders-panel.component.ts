import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
  FillData,
  FillValue,
  placeholderText,
  TemplateField,
  TemplateRepeat,
} from '../../../engine/placeholders';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { ContractToolsService } from '../../../core/services/contract-tools/contract-tools.service';
import { FeedbackService } from '../../../core/services/feedback/feedback.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { businessPlaceholders } from '../editor.options';
import { PreviewKind } from '../../../core/enums/preview-kind.enum';

/** Text placeholders: insert them, see the ones in the document, type values and fill. */
@Component({
  selector: 'dc-wce-placeholders-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, EmptyState, Icon, IconButton, NgTemplateOutlet, TextField, TranslatePipe],
  templateUrl: './placeholders-panel.component.html',
  styleUrl: './placeholders-panel.component.scss',
})
export class PlaceholdersPanel {
  protected readonly Preview = PreviewKind;
  protected readonly session = inject(EditorSessionService);
  protected readonly tools = inject(ContractToolsService);
  private readonly commands = inject(EditorCommandsService);
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  protected readonly Panel = SidePanel;
  protected readonly groups = businessPlaceholders(this.i18n.t.bind(this.i18n));
  /** Lists the document's placeholders above the insert card, for screens built around them. */
  readonly fieldsFirst = input(false);
  /** Offers value boxes and Fill; a template screen keeps its placeholders and turns this off. */
  readonly fillable = input(true);
  /** Offers the insert card; off where the document cannot change. */
  readonly insertable = input(true);
  /** How a placeholder is written with this editor's marks, for the hints. */
  protected readonly example = computed(() =>
    placeholderText('name', this.session.placeholderSyntax())
  );

  protected addPlaceholder(key: string) {
    this.commands.addPlaceholder(key);
  }

  /** Name typed for a new placeholder. */
  protected readonly customKey = signal('');

  protected addCustom() {
    const name = this.customKey().trim();
    if (!name) return;
    if (this.commands.addPlaceholder(name)) this.customKey.set('');
  }

  protected go(f: TemplateField) {
    this.session.view?.reveal(f.first.para, f.first.start, f.first.end);
  }

  protected setValue(key: string, v: string) {
    this.session.placeholderValues.update(m => ({ ...m, [key]: v }));
  }

  protected addRow(r: TemplateRepeat) {
    this.session.placeholderRows.update(m => ({ ...m, [r.key]: [...(m[r.key] ?? []), {}] }));
  }

  protected removeRow(r: TemplateRepeat, i: number) {
    this.session.placeholderRows.update(m => ({
      ...m,
      [r.key]: (m[r.key] ?? []).filter((_, n) => n !== i),
    }));
  }

  protected setRow(r: TemplateRepeat, i: number, key: string, v: string) {
    this.session.placeholderRows.update(m => ({
      ...m,
      [r.key]: (m[r.key] ?? []).map((row, n) => (n === i ? { ...row, [key]: v } : row)),
    }));
  }

  protected fill() {
    const editor = this.session.editor;
    if (!editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    const data: Record<string, FillValue> = Object.create(null);
    for (const [k, v] of Object.entries(this.session.placeholderValues())) if (v) data[k] = v;
    for (const [k, list] of Object.entries(this.session.placeholderRows()))
      if (list?.length) data[k] = list as FillData[];
    const n = editor.fill(data);
    this.feedback.info('WORD_EDITOR_MSG_FILLED', { n });
    this.session.focus();
  }
}

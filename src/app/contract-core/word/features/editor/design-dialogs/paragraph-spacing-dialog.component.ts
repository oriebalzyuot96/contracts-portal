import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { StylesService } from '../../../core/services/styles/styles.service';
import { defaultSpacing, presetSpacing, type ParagraphSpacing, type SpacingPreset } from '../../../engine/style-sets';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { spacingChoices } from '../editor.options';

const TWIPS_PER_POINT = 20;
const LINE_UNITS = 240;
const MAX_POINTS = 1584;
const round = (n: number, step: number) => Math.round(n / step) / Math.round(1 / step);

/**
 * Design > Paragraph Spacing > Custom: the document's default space before and after a paragraph,
 * in points, and its line spacing as a multiple of a single line. A preset fills the three fields.
 */
@Component({
  selector: 'dc-wce-paragraph-spacing-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, TextField, TranslatePipe],
  templateUrl: './paragraph-spacing-dialog.component.html',
  styleUrl: './design-dialogs.scss',
})
export class ParagraphSpacingDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly styles = inject(StylesService);
  private readonly i18n = inject(I18nService);
  private readonly start: ParagraphSpacing = this.session.editor ? defaultSpacing(this.session.editor) : { before: 0, after: 0, line: LINE_UNITS };

  protected readonly presets = spacingChoices(this.i18n.t.bind(this.i18n));
  /** Space before and after in points, line spacing in lines. */
  protected readonly before = signal(this.start.before / TWIPS_PER_POINT);
  protected readonly after = signal(this.start.after / TWIPS_PER_POINT);
  protected readonly line = signal(round(this.start.line / LINE_UNITS, 0.01));
  protected readonly spacing = computed<ParagraphSpacing>(() => ({
    before: Math.round(this.before() * TWIPS_PER_POINT),
    after: Math.round(this.after() * TWIPS_PER_POINT),
    line: Math.round(this.line() * LINE_UNITS),
  }));
  protected readonly changed = computed(() => {
    const now = this.spacing();
    return now.before !== this.start.before || now.after !== this.start.after || now.line !== this.start.line;
  });
  protected readonly preset = computed(() => {
    const now = this.spacing();
    return this.presets.find(p => {
      const s = presetSpacing(p.value);
      return s.before === now.before && s.after === now.after && s.line === now.line;
    })?.value;
  });

  protected usePreset(preset: SpacingPreset): void {
    const s = presetSpacing(preset);
    this.before.set(s.before / TWIPS_PER_POINT);
    this.after.set(s.after / TWIPS_PER_POINT);
    this.line.set(round(s.line / LINE_UNITS, 0.01));
  }

  protected setPoints(which: 'before' | 'after', text: string): void {
    const n = Number(text);
    if (Number.isFinite(n)) this[which].set(Math.min(MAX_POINTS, Math.max(0, round(n, 0.5))));
  }

  protected setLine(text: string): void {
    const n = Number(text);
    if (Number.isFinite(n)) this.line.set(Math.min(10, Math.max(0.5, round(n, 0.01))));
  }

  protected async apply(): Promise<void> {
    await this.styles.customSpacing(this.spacing());
    this.closed.emit();
  }
}

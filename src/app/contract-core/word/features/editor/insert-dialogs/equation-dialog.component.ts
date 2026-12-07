import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { latexToOmml, ommlLinear } from '../../../engine/equation';
import { layoutMath } from '../../../engine/math-layout';
import { renderMath } from '../../../engine/math-render';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { Switch } from '../../../shared/ui/switch/switch.component';
import { Textarea } from '../../../shared/ui/textarea/textarea.component';
import { EQUATION_GROUP_KEYS, EQUATION_PALETTE } from './constants/equation-dialog.constants';
import { EquationPaletteGroup } from './enums/equation-palette-group.enum';
import { EquationPaletteItem } from './models/equation-dialog.model';

/** Size of the preview, in pixels per em. */
const PREVIEW_PX = 24;

/**
 * Equation: type it in linear form (\frac{a}{b} or a/b, x^2, x_i, \sqrt{x}, \sum_{i=1}^{n} i,
 * \begin{pmatrix}...\end{pmatrix}, \alpha, \le) or build it from the palette, and see it drawn as it
 * will be on the page. Insert writes a Word equation (OMML), in the text or on a line of its own.
 * With an equation selected or next to the caret the dialog opens on it and replaces it.
 */
@Component({
  selector: 'dc-wce-equation-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Segmented, Switch, Textarea, TranslatePipe],
  templateUrl: './equation-dialog.component.html',
  styleUrls: ['./insert-dialogs.scss', './equation-dialog.component.scss'],
})
export class EquationDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly field = viewChild.required(Textarea);
  private readonly previewHost = viewChild<ElementRef<HTMLElement>>('preview');

  private readonly target = this.session.editor!.equationAt();
  protected readonly editing = !!this.target;
  protected readonly input = signal(this.target?.latex ?? '');
  protected readonly display = signal(this.target?.display ?? false);
  protected readonly group = signal(EquationPaletteGroup.Structures);
  protected readonly groupOptions: SegmentOption<EquationPaletteGroup>[] = Object.values(EquationPaletteGroup).map(g => ({
    value: g,
    label: this.i18n.t(EQUATION_GROUP_KEYS[g]),
    testId: 'equation-group-' + g,
  }));
  protected readonly items = computed(() => EQUATION_PALETTE[this.group()]);
  protected readonly omml = computed(() => latexToOmml(this.input(), this.display()));
  protected readonly empty = computed(() => !this.input().trim());
  protected readonly linear = computed(() => {
    const e = this.omml();
    return e ? ommlLinear(e) : '';
  });
  protected readonly invalid = computed(() => !this.empty() && !this.omml());

  constructor() {
    effect(() => {
      const host = this.previewHost()?.nativeElement;
      if (!host) return;
      const e = this.omml();
      host.replaceChildren(...(e ? [renderMath(layoutMath(e, PREVIEW_PX), this.linear())] : []));
    });
  }

  protected label(item: EquationPaletteItem): string {
    return item.key ? this.i18n.t(item.key) : item.insert.trim();
  }

  /** Puts a palette item in at the input's caret and leaves the caret where typing goes on. */
  protected pick(item: EquationPaletteItem): void {
    const field = this.field();
    const value = this.input();
    const at = Math.min(field.caret(), value.length);
    field.replace(value.slice(0, at) + item.insert + value.slice(at), at + (item.caret ?? item.insert.length));
    field.focus();
  }

  protected apply(): void {
    const omml = this.omml();
    if (!omml) return;
    this.commands.applyEquation(omml, this.target ? { pid: this.target.pid, index: this.target.index } : null);
    this.closed.emit();
  }
}

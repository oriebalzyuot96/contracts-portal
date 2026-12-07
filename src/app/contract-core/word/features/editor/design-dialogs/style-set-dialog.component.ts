import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { StylesService } from '../../../core/services/styles/styles.service';
import { canResetStyles, styleSetLook, type StyleSet } from '../../../engine/style-sets';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { styleSetChoices } from '../editor.options';

/** The colour a style set gives the text of a shaded heading. */
const SHADED_TEXT = '#FFFFFF';

/**
 * Design > Document Formatting: every style set as a small page showing its title, heading and
 * body text. Picking one restyles the whole document at once; Reset brings back the styles the
 * document had before any set was applied in this session.
 */
@Component({
  selector: 'dc-wce-style-set-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, TranslatePipe],
  templateUrl: './style-set-dialog.component.html',
  styleUrl: './design-dialogs.scss',
})
export class StyleSetDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly styles = inject(StylesService);
  private readonly i18n = inject(I18nService);

  protected readonly cards = styleSetChoices(this.i18n.t.bind(this.i18n)).map(o => {
    const look = styleSetLook(o.value);
    return { set: o.value, label: o.label, look, headingColor: look.shade ? SHADED_TEXT : look.headingColor, heading: `${look.headingLatin}, ${look.headingCs}`, body: `${look.bodyLatin}, ${look.bodyCs}` };
  });
  protected readonly current = this.styles.lastStyleSet;
  protected readonly canReset = signal(!!this.session.editor && canResetStyles(this.session.editor));

  protected async pick(set: StyleSet): Promise<void> {
    await this.styles.styleSet(set);
    this.canReset.set(true);
  }

  protected async reset(): Promise<void> {
    await this.styles.resetStyles();
  }
}

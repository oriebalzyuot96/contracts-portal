import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PageAction } from '../../../core/enums/editor-action.enum';
import { ListGallery, ListMenuAction } from '../../../core/enums/styles.enum';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { TableAction } from '../../../core/enums/editor-action.enum';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ListsService } from '../../../core/services/lists/lists.service';
import { attr, child } from '../../../engine/xml';
import type { ParagraphFormat } from '../../../engine/editor';
import { TWIPS_PER_CM } from '../../../engine/page-setup';
import { Button } from '../../../shared/ui/button/button.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Section } from '../../../shared/ui/section/section.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { alignOptions, lineOptions } from '../editor.options';
import { SIZE_OPTIONS } from '../constants/editor.constants';
import { wrapOptions } from '../editor-insert.options';

const TWIPS_PER_PT = 20;
const PT_PER_CM = 28.3465;
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Properties: the formatting of the caret or selection in one place, as Collabora's sidebar deck
 * shows it: character (font, size, bold, italic, underline, strike), paragraph (alignment, line
 * spacing, spacing before and after, indents) and the dialogs of what the caret is in.
 */
@Component({
  selector: 'dc-wce-properties-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dropdown, Icon, IconButton, Section, TextField, TranslatePipe],
  templateUrl: './properties-panel.component.html',
  styleUrl: './properties-panel.component.scss',
})
export class PropertiesPanel {
  protected readonly session = inject(EditorSessionService);
  protected readonly commands = inject(EditorCommandsService);
  private readonly lists = inject(ListsService);
  private readonly i18n = inject(I18nService);
  protected readonly Panel = SidePanel;
  protected readonly Table = TableAction;
  protected readonly Setup = PageAction.Setup;
  protected readonly Restart = ListMenuAction.Restart;
  protected readonly Continue = ListMenuAction.Continue;

  protected readonly Bullet = ListGallery.Bullet;
  protected readonly Number = ListGallery.Number;
  protected readonly sizes = SIZE_OPTIONS;
  protected readonly lines = lineOptions(this.i18n.t.bind(this.i18n));
  protected readonly aligns = computed(() => alignOptions(this.i18n.t.bind(this.i18n), this.session.fmt().rtl));
  protected readonly para = computed<ParagraphFormat | null>(() => {
    this.session.caretTick();
    return this.session.editor?.paragraphFormat() ?? null;
  });
  protected readonly inTable = computed(() => {
    this.session.caretTick();
    return !!this.session.editor?.cellAt();
  });
  protected readonly editable = computed(() => this.session.canEdit());
  protected readonly wraps = wrapOptions(this.i18n.t.bind(this.i18n));
  protected readonly inList = computed(() => {
    this.session.caretTick();
    const id = attr(child(child(this.session.editor?.currentPara().pPr ?? null, 'numPr'), 'numId'), 'val');
    return !!id && id !== '0';
  });
  /** The paper of the page the caret is on, in centimetres, and whether it lies on its long side. */
  protected readonly page = computed(() => {
    this.session.caretTick();
    const view = this.session.view;
    const size = view?.pageSizePt(view.currentPage());
    return size ? { w: round(size.width / PT_PER_CM), h: round(size.height / PT_PER_CM), landscape: size.width > size.height } : null;
  });

  /** Applies the first library entry of a gallery, as the toolbar's list buttons do. */
  protected startList(gallery: ListGallery): void {
    const first = this.lists.options(gallery).find(o => String(o.value).startsWith('preset:'));
    if (first) void this.lists.pick(gallery, String(first.value));
  }

  protected listCommand(value: ListMenuAction): void {
    void this.lists.pick(ListGallery.Number, value);
  }

  protected readonly beforePt = computed(() => round((this.para()?.before ?? 0) / TWIPS_PER_PT));
  protected readonly afterPt = computed(() => round((this.para()?.after ?? 0) / TWIPS_PER_PT));
  protected readonly startCm = computed(() => round((this.para()?.start ?? 0) / TWIPS_PER_CM));
  protected readonly endCm = computed(() => round((this.para()?.end ?? 0) / TWIPS_PER_CM));

  /** Writes one spacing or indent field, in points or centimetres, when the text is a number. */
  protected setSpace(key: 'before' | 'after' | 'start' | 'end', text: string): void {
    const n = parseFloat(text.replace(',', '.'));
    if (!Number.isFinite(n)) return;
    const twips = Math.round(n * (key === 'before' || key === 'after' ? TWIPS_PER_PT : TWIPS_PER_CM));
    this.commands.applyParagraph({ [key]: Math.max(0, twips) });
  }

  protected setSize(text: string): void {
    const n = parseFloat(text.replace(',', '.'));
    if (Number.isFinite(n) && n >= 1 && n <= 400) this.commands.setSize(n);
  }
}

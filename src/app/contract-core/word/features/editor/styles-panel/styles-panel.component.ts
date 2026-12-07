import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { StyleFilter } from '../../../core/enums/styles.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { StylesService } from '../../../core/services/styles/styles.service';
import { listStyles, specOf, StyleInfo } from '../../../engine/style-defs';
import { DIRECTION, directFormatting } from '../../../engine/style-edit';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Section } from '../../../shared/ui/section/section.component';
import { DIRECT_LABELS, KIND_GLYPH, KIND_LABEL } from './constants/styles-panel.constants';

/** Preview names stay readable: sizes are clamped to this range of pixels. */
const PREVIEW_MIN_PX = 11;
const PREVIEW_MAX_PX = 20;

/**
 * Word's Styles pane: every style with a preview, applied with a click; per style "Update to
 * match selection", Modify and Delete (built-in ones cannot be deleted); New Style; and the
 * direct formatting at the caret, with Clear Formatting and Clear All.
 */
@Component({
  selector: 'dc-wce-styles-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dropdown, Icon, IconButton, Section, TranslatePipe],
  templateUrl: './styles-panel.component.html',
  styleUrl: './styles-panel.component.scss',
})
export class StylesPanel {
  protected readonly session = inject(EditorSessionService);
  protected readonly styles = inject(StylesService);
  protected readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  protected readonly Panel = SidePanel;
  protected readonly kindLabel = KIND_LABEL;
  protected readonly kindGlyph = KIND_GLYPH;
  protected readonly filter = signal(StyleFilter.Recommended);
  protected readonly preview = signal(true);
  protected readonly filters: DropdownOption<StyleFilter>[] = [
    { value: StyleFilter.Recommended, label: this.i18n.t('WORD_EDITOR_STYLES_RECOMMENDED') },
    { value: StyleFilter.Paragraph, label: this.i18n.t('WORD_EDITOR_STYLE_KIND_PARAGRAPH') },
    { value: StyleFilter.Character, label: this.i18n.t('WORD_EDITOR_STYLE_KIND_CHARACTER') },
    { value: StyleFilter.Linked, label: this.i18n.t('WORD_EDITOR_STYLE_KIND_LINKED') },
    { value: StyleFilter.Table, label: this.i18n.t('WORD_EDITOR_STYLE_KIND_TABLE') },
  ];

  /** The current paragraph style, marked in the list. */
  protected readonly current = computed(() => this.session.fmt().style);

  private readonly allStyles = computed(() => {
    this.session.defsTick();
    const doc = this.session.doc;
    return doc ? listStyles(doc.defs.styles) : [];
  });

  protected readonly items = computed(() => {
    const f = this.filter();
    const current = this.current();
    return this.allStyles().filter((s) => (f === StyleFilter.Recommended ? !s.hidden || s.id === current : s.kind === f.valueOf()));
  });

  /** Font, size, weight and colour of each name, like Word's "Show Preview". */
  protected readonly looks = computed(() => {
    const doc = this.session.doc;
    const out = new Map<string, Record<string, string>>();
    if (!doc || !this.preview()) return out;
    for (const s of this.allStyles()) {
      const spec = specOf(doc.styles, s.latent ? null : s.id, s.kind);
      const px = Math.min(PREVIEW_MAX_PX, Math.max(PREVIEW_MIN_PX, (spec.size * 4) / 3));
      out.set(s.id, {
        'font-family': `"${spec.font}"`,
        'font-size': `${px}px`,
        'font-weight': spec.bold ? '700' : '400',
        'font-style': spec.italic ? 'italic' : 'normal',
        'text-decoration': spec.underline ? 'underline' : 'none',
        color: spec.color ? '#' + spec.color : 'inherit',
      });
    }
    return out;
  });

  /** Direct formatting at the caret: Word's "Reveal Formatting". */
  protected readonly direct = computed(() => {
    this.session.caretTick();
    this.session.defsTick();
    const ed = this.session.editor;
    if (!ed) return { para: [], run: [] };
    const label = ([name, value]: [string, string]) => {
      const key = DIRECT_LABELS[name];
      return { name, text: `${key ? this.i18n.t(key) : name}${value ? ': ' + value : ''}` };
    };
    const d = directFormatting(ed);
    return { para: d.para.map(label), run: d.run.map(label) };
  });

  /** The document's default paragraph style (usually Normal): Clear All resets to it. */
  private readonly defaultStyle = computed(() => {
    this.session.defsTick();
    const styles = this.session.doc?.defs.styles?.documentElement;
    const all = styles ? Array.from(styles.children) : [];
    const fallback = all.find(
      (s) => s.localName === 'style' && s.getAttribute('w:type') === 'paragraph' && ['1', 'true', 'on'].includes(s.getAttribute('w:default') ?? '')
    );
    return fallback?.getAttribute('w:styleId') ?? 'Normal';
  });

  /** A selection may hold formatting the caret summary does not show, so it can always be cleared. */
  private readonly hasSelection = computed(() => {
    this.session.caretTick();
    return !!this.session.editor && !this.session.editor.collapsed;
  });

  /** Clear Formatting only removes direct formatting; with none here the button does nothing. */
  protected readonly canClearFormatting = computed(() => {
    const d = this.direct();
    const clearable = d.para.filter((x) => !DIRECTION.includes(x.name)).length + d.run.length;
    return this.hasSelection() || clearable > 0;
  });

  /**
   * Clear All also resets the paragraph to the default style, which moves the text (a title
   * becomes body text). With nothing to remove it is off, so a click cannot shift the page.
   */
  protected readonly canClearAll = computed(() => {
    const style = this.current();
    return this.canClearFormatting() || (!!style && style !== this.defaultStyle());
  });

  protected apply(s: StyleInfo): void {
    void this.styles.apply(s.id);
  }
}

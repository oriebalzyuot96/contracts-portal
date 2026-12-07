import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { ParagraphAlign } from '../../../core/enums/editor-action.enum';
import { StyleDialogRequest } from '../../../core/models/styles.models';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { StylesService } from '../../../core/services/styles/styles.service';
import { TWIPS_PER_CM } from '../../../engine/page-setup';
import {
  basedOnChoices,
  listStyles,
  nameTaken,
  specOf,
  StyleKind,
  StyleSpec,
} from '../../../engine/style-defs';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { KIND_LABEL } from '../styles-panel/constants/styles-panel.constants';
import { NumberField } from './enums/number-field.enum';

const TWIPS_PER_PT = 20;
const NONE = '';
const BLACK = '000000';
/** Shown with two decimals. */
const round = (n: number) => Math.round(n * 100) / 100;
/** Toolbar alignments and the stored w:jc: start is left and end is right, also in right-to-left paragraphs. */
const JC: Record<ParagraphAlign, string> = {
  [ParagraphAlign.Start]: 'left',
  [ParagraphAlign.Center]: 'center',
  [ParagraphAlign.End]: 'right',
  [ParagraphAlign.Both]: 'both',
};

/**
 * Word's Create New Style from Formatting and Modify Style dialogs: name, type, base and next
 * style, font, size, colour, bold, italic, underline, alignment, direction, spacing, line spacing,
 * indents, border, shading, keep with next and outline level, with a preview.
 */
@Component({
  selector: 'dc-wce-style-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    Checkbox,
    ColorField,
    Dialog,
    Dropdown,
    IconButton,
    Segmented,
    TextField,
    TranslatePipe,
  ],
  templateUrl: './style-dialog.component.html',
  styleUrl: './style-dialog.component.scss',
})
export class StyleDialog {
  readonly request = input.required<StyleDialogRequest>();
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly styles = inject(StylesService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);
  protected readonly Field = NumberField;

  /** The style being written, in the file's units. */
  protected readonly spec = linkedSignal<StyleSpec>(() => this.initial(this.request()));
  protected readonly isNew = computed(() => !this.request().id);
  protected readonly paragraphLike = computed(
    () =>
      this.spec().kind === StyleKind.Paragraph ||
      this.spec().kind === StyleKind.Linked ||
      this.spec().kind === StyleKind.Table
  );

  protected readonly kindOptions: DropdownOption<StyleKind>[] = (
    [StyleKind.Paragraph, StyleKind.Character, StyleKind.Linked, StyleKind.Table] as const
  ).map(k => ({ value: k, label: this.t(KIND_LABEL[k]), testId: `style-kind-${k}` }));
  protected readonly alignOptions: SegmentOption<string>[] = [
    {
      value: JC[ParagraphAlign.Start],
      label: this.t('WORD_EDITOR_ALIGN_START'),
      testId: 'style-align-start',
    },
    {
      value: JC[ParagraphAlign.Center],
      label: this.t('WORD_EDITOR_ALIGN_CENTER'),
      testId: 'style-align-center',
    },
    {
      value: JC[ParagraphAlign.End],
      label: this.t('WORD_EDITOR_ALIGN_END'),
      testId: 'style-align-end',
    },
    {
      value: JC[ParagraphAlign.Both],
      label: this.t('WORD_EDITOR_ALIGN_BOTH'),
      testId: 'style-align-both',
    },
  ];
  protected readonly dirOptions: SegmentOption<boolean>[] = [
    { value: true, label: this.t('WORD_EDITOR_DIR_RTL'), testId: 'style-rtl' },
    { value: false, label: this.t('WORD_EDITOR_DIR_LTR'), testId: 'style-ltr' },
  ];
  protected readonly lineOptions: DropdownOption<number>[] = [
    { value: 240, label: this.t('WORD_EDITOR_LINE_SINGLE') },
    { value: 276, label: '1.15' },
    { value: 360, label: '1.5' },
    { value: 480, label: this.t('WORD_EDITOR_LINE_DOUBLE') },
  ];
  protected readonly outlineOptions: DropdownOption<number>[] = [
    { value: -1, label: this.t('WORD_EDITOR_BODY_TEXT') },
    ...Array.from({ length: 9 }, (_, i) => ({
      value: i,
      label: this.t('WORD_EDITOR_LEVEL_N', { n: i + 1 }),
    })),
  ];

  protected readonly basedOnOptions = computed<DropdownOption[]>(() => {
    const doc = this.session.doc;
    if (!doc) return [];
    return [
      { value: NONE, label: this.t('WORD_EDITOR_STYLE_NONE') },
      ...basedOnChoices(doc.styles, this.request().id, this.spec().kind).map(s => ({
        value: s.id,
        label: s.name,
      })),
    ];
  });
  protected readonly nextOptions = computed<DropdownOption[]>(() => {
    const own = this.request().id;
    const list =
      this.session.doc?.styles.paragraphStyles().map(s => ({ value: s.id, label: s.name })) ?? [];
    return own ? list : [{ value: NONE, label: this.t('WORD_EDITOR_STYLE_NEXT_SAME') }, ...list];
  });
  protected readonly fontOptions = computed<DropdownOption[]>(() => {
    const list = this.session.fontOptions();
    const font = this.spec().font;
    return list.some(o => o.value === font) ? list : [{ value: font, label: font }, ...list];
  });

  protected readonly error = computed(() => {
    const name = this.spec().name.trim();
    if (!name) return 'WORD_EDITOR_STYLE_ERR_NAME' as const;
    if (nameTaken(this.session.doc?.defs.styles ?? null, name, this.request().id))
      return 'WORD_EDITOR_STYLE_ERR_TAKEN' as const;
    return null;
  });

  /** Values for the number fields in points and centimetres. */
  protected readonly shown = computed(() => {
    const s = this.spec();
    return {
      size: s.size,
      before: round(s.before / TWIPS_PER_PT),
      after: round(s.after / TWIPS_PER_PT),
      start: round(s.start / TWIPS_PER_CM),
      end: round(s.end / TWIPS_PER_CM),
      first: round(s.firstLine / TWIPS_PER_CM),
    };
  });

  /** Sample text drawn with the style, like the preview of Word's dialog. */
  protected readonly look = computed(() => {
    const s = this.spec();
    return {
      'font-family': `"${s.font}"`,
      'font-size': `${(s.size * 4) / 3}px`,
      'font-weight': s.bold ? '700' : '400',
      'font-style': s.italic ? 'italic' : 'normal',
      'text-decoration': s.underline ? 'underline' : 'none',
      color: '#' + (s.color ?? BLACK),
      'text-align':
        s.align === 'both'
          ? 'justify'
          : s.align === 'right'
            ? 'end'
            : s.align === 'center'
              ? 'center'
              : 'start',
      'padding-inline-start': `${s.start / 15}px`,
      'padding-inline-end': `${s.end / 15}px`,
      'text-indent': `${s.firstLine / 15}px`,
      border: s.border ? `1px solid #${s.border}` : 'none',
      background: s.shading ? '#' + s.shading : 'transparent',
    };
  });

  private initial(r: StyleDialogRequest): StyleSpec {
    const doc = this.session.doc!;
    if (r.id) {
      const info = listStyles(doc.defs.styles).find(s => s.id === r.id);
      return specOf(doc.styles, r.id, info?.kind ?? StyleKind.Paragraph);
    }
    // A new style starts from the formatting at the caret and is based on its paragraph style.
    const f = this.session.fmt();
    const base = doc.styles.styles.has(f.style) ? f.style : null;
    const spec = specOf(doc.styles, base, StyleKind.Paragraph);
    return {
      ...spec,
      name: this.freeName(),
      kind: StyleKind.Paragraph,
      basedOn: base,
      next: null,
      font: f.font || spec.font,
      size: f.size,
      color:
        f.color.replace('#', '').toUpperCase() === BLACK
          ? spec.color
          : f.color.replace('#', '').toUpperCase(),
      bold: f.bold,
      italic: f.italic,
      underline: f.underline,
      align: JC[f.align as ParagraphAlign] ?? spec.align,
      rtl: f.rtl,
    };
  }

  /** Word's "Style1", "Style2"... */
  private freeName(): string {
    const styles = this.session.doc?.defs.styles ?? null;
    let n = 1;
    while (nameTaken(styles, this.t('WORD_EDITOR_STYLE_DEFAULT_NAME', { n }), null)) n++;
    return this.t('WORD_EDITOR_STYLE_DEFAULT_NAME', { n });
  }

  protected set<K extends keyof StyleSpec>(key: K, value: StyleSpec[K]): void {
    this.spec.update(s => ({ ...s, [key]: value }));
  }

  /** A paragraph and a linked style keep their base; other changes of type need a base of the new type. */
  protected setKind(kind: StyleKind): void {
    const family = (k: StyleKind) => (k === StyleKind.Linked ? 'paragraph' : k);
    this.spec.update(s => ({
      ...s,
      kind,
      basedOn: family(kind) === family(s.kind) ? s.basedOn : null,
      next: family(kind) === 'paragraph' ? s.next : null,
    }));
  }

  protected setNumber(field: NumberField, text: string): void {
    const n = parseFloat(text.replace(',', '.'));
    if (!Number.isFinite(n)) return;
    const twips = (cm: number) => Math.round(cm * TWIPS_PER_CM);
    this.spec.update(s => {
      switch (field) {
        case NumberField.Size:
          return { ...s, size: Math.min(1638, Math.max(1, Math.round(n * 2) / 2)) };
        case NumberField.Before:
          return { ...s, before: Math.max(0, Math.round(n * TWIPS_PER_PT)) };
        case NumberField.After:
          return { ...s, after: Math.max(0, Math.round(n * TWIPS_PER_PT)) };
        case NumberField.Start:
          return { ...s, start: twips(n) };
        case NumberField.End:
          return { ...s, end: twips(n) };
        case NumberField.First:
          return { ...s, firstLine: twips(n) };
      }
    });
  }

  protected color(hex: string): string {
    return hex.replace('#', '').toUpperCase();
  }

  protected save(): void {
    if (this.error()) return;
    void this.styles.save(this.request().id, {
      ...this.spec(),
      basedOn: this.spec().basedOn || null,
      next: this.spec().next || null,
    });
  }
}

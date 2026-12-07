import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ClauseTemplate, PageTemplate } from '../../../engine/building-blocks';
import { DesignedPage, DesignPart, DesignTheme } from '../../../engine/designed-blocks';
import { GalleryCategory, GalleryLangChoice, GalleryTab } from '../../../core/enums/gallery.enum';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { TextDirection } from '../../../core/enums/text-direction.enum';
import { TranslationKey } from '../../../core/i18n/translation-key';
import { SavedPart } from '../../../core/models/gallery.models';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { GALLERY_LIMITS } from '../../../core/services/gallery/constants/gallery.constants';
import { GalleryService } from '../../../core/services/gallery/gallery.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { Button } from '../../../shared/ui/button/button.component';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import type { ThumbLine, DesignThumb, TableThumb } from './types/gallery-panel.types';
import { GalleryLang } from '../../../engine/building-blocks.enum';
import { DesignedTable, TableDesignLook } from '../../../engine/designed-tables';
import { TABLE_LOOKS } from '../../../shared/constants/gallery-tables.constants';

const CATEGORY_LABELS: Record<GalleryCategory, TranslationKey> = {
  [GalleryCategory.Clause]: 'WORD_EDITOR_GALLERY_CATEGORY_CLAUSE',
  [GalleryCategory.Page]: 'WORD_EDITOR_GALLERY_CATEGORY_PAGE',
  [GalleryCategory.Other]: 'WORD_EDITOR_GALLERY_CATEGORY_OTHER',
};

/**
 * Word's Quick Parts for contracts: clauses and pages to insert, the person's own saved selections,
 * and the company library (waiting for its server). Each item shows a small preview first.
 */
@Component({
  selector: 'dc-wce-gallery-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    EmptyState,
    Icon,
    IconButton,
    NgTemplateOutlet,
    Segmented,
    TextField,
    TranslatePipe,
  ],
  templateUrl: './gallery-panel.component.html',
  styleUrl: './gallery-panel.component.scss',
})
export class GalleryPanel {
  protected readonly session = inject(EditorSessionService);
  protected readonly gallery = inject(GalleryService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);
  protected readonly Panel = SidePanel;
  protected readonly Tab = GalleryTab;
  protected readonly categoryLabels = CATEGORY_LABELS;
  protected readonly nameMax = GALLERY_LIMITS.name;
  /** Names follow the app's language; previews follow the language the content goes in. */
  protected readonly uiLang = this.i18n.dir === TextDirection.Rtl ? 'ar' : 'en';

  protected readonly tabs: SegmentOption<GalleryTab>[] = [
    {
      value: GalleryTab.Clauses,
      label: this.t('WORD_EDITOR_GALLERY_CLAUSES'),
      testId: 'gallery-tab-clauses',
    },
    {
      value: GalleryTab.Pages,
      label: this.t('WORD_EDITOR_GALLERY_PAGES'),
      testId: 'gallery-tab-pages',
    },
    {
      value: GalleryTab.Mine,
      label: this.t('WORD_EDITOR_GALLERY_MINE'),
      testId: 'gallery-tab-mine',
    },
    {
      value: GalleryTab.Designed,
      label: this.t('WORD_EDITOR_GALLERY_DESIGNED'),
      testId: 'gallery-tab-designed',
    },
    {
      value: GalleryTab.Tables,
      label: this.t('WORD_EDITOR_GALLERY_TABLES'),
      testId: 'gallery-tab-tables',
    },
    ...(this.gallery.company.isAvailable
      ? [
          {
            value: GalleryTab.Company,
            label: this.t('WORD_EDITOR_GALLERY_COMPANY'),
            testId: 'gallery-tab-company',
          },
        ]
      : []),
  ];
  protected readonly langs: SegmentOption<GalleryLangChoice>[] = [
    {
      value: GalleryLangChoice.Auto,
      label: this.t('WORD_EDITOR_GALLERY_LANG_AUTO'),
      testId: 'gallery-lang-auto',
    },
    { value: GalleryLangChoice.Arabic, label: 'العربية', lang: 'ar', testId: 'gallery-lang-ar' },
    { value: GalleryLangChoice.English, label: 'English', lang: 'en', testId: 'gallery-lang-en' },
  ];
  protected readonly categories: SegmentOption<GalleryCategory>[] = Object.values(
    GalleryCategory
  ).map(c => ({ value: c, label: this.t(CATEGORY_LABELS[c]), testId: 'gallery-category-' + c }));

  protected readonly draftName = signal('');
  protected readonly draftCategory = signal(GalleryCategory.Clause);
  /** The saved part whose name is being edited. */
  protected readonly renaming = signal<string | null>(null);
  protected readonly renameText = signal('');
  protected readonly previewDir = computed(() =>
    this.gallery.lang() === GalleryLang.Ar ? 'rtl' : 'ltr'
  );

  constructor() {
    void this.gallery.loadContent();
  }

  protected clausePreview(c: ClauseTemplate): { title: string; text: string } {
    const v = c[this.gallery.lang()];
    return { title: v.title, text: this.gallery.display(v.body[0]) };
  }

  protected pageThumb(p: PageTemplate): ThumbLine[] {
    const lang = this.gallery.lang();
    return p.parts.map(part => ({
      kind: part.kind,
      text: 'text' in part ? this.gallery.display(part.text[lang]) : '',
    }));
  }

  protected readonly themeOptions: SegmentOption<string>[] = this.gallery.themes.map(t => ({
    value: t.id,
    label: t.name[this.uiLang],
    testId: 'gallery-theme-' + t.id,
  }));

  protected designThumb(page: DesignedPage): DesignThumb[] {
    const lang = this.gallery.lang();
    const line = (part: DesignPart): DesignThumb => {
      if (part.kind === 'frame') return { kind: part.kind, text: '', inner: part.parts.map(line) };
      if (part.kind === 'table')
        return { kind: part.kind, text: '', cols: part.head.length, rows: part.rows.length + 1 };
      return { kind: part.kind, text: 'text' in part ? this.gallery.display(part.text[lang]) : '' };
    };
    return page.parts.map(line);
  }

  protected readonly lookOptions: SegmentOption<TableDesignLook>[] = TABLE_LOOKS.map(l => ({
    value: l.id,
    label: l.name[this.uiLang],
    testId: 'gallery-look-' + l.id,
  }));

  protected readonly restyleThumb: TableThumb = { cols: 3, rows: 4, totals: 0 };

  protected tableThumb(t: DesignedTable): TableThumb {
    return { cols: t.head.length, rows: t.rows.length + 1, totals: t.totals ?? 0 };
  }

  /** The preview roles of cell `c`, counted row by row, as the design colours them. */
  protected cellClass(c: number, t: TableThumb): string {
    const row = Math.floor(c / t.cols);
    if (!row) return 'wce-design-head';
    const roles: string[] = [];
    if (row >= t.rows - t.totals) roles.push('wce-design-total');
    else if (row % 2 === 0) roles.push('wce-design-band');
    if (c % t.cols === 0) roles.push('wce-design-first');
    return roles.join(' ');
  }

  /** The theme's paper colours for a preview: data, not interface tokens, so the preview matches the document. */
  protected readonly themeStyle = computed(() => this.themeColours(this.gallery.theme()));

  protected themeColours(t: DesignTheme): Record<string, string> {
    return {
      '--wce-design-primary': '#' + t.primary,
      '--wce-design-soft': '#' + t.soft,
      '--wce-design-line': '#' + t.line,
      '--wce-design-on-primary': '#' + t.onPrimary,
      '--wce-design-muted': '#' + t.muted,
    };
  }

  protected cells(n: number): number[] {
    return Array.from({ length: n }, (_, i) => i);
  }

  protected save() {
    if (this.gallery.save(this.draftName(), this.draftCategory())) this.draftName.set('');
  }

  protected startRename(part: SavedPart) {
    this.renaming.set(part.id);
    this.renameText.set(part.name);
  }

  protected commitRename(id: string) {
    if (this.gallery.rename(id, this.renameText())) this.renaming.set(null);
  }
}

import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { GalleryLang } from '../../../engine/building-blocks.enum';
import { DesignedPage, DesignPart } from '../../../engine/designed-blocks';
import { FIELD_META, FieldType } from '../../../engine/fields';
import { NumberFormat, NumberPlace, PartDesign } from '../../../engine/header-footer-designs.enum';
import type { PartKind } from '../../../engine/header-footer-designs';
import { DiagramKind, TextBoxDesign } from '../../../engine/insert-shapes.enum';
import { GalleryLangChoice, GalleryTab } from '../../../core/enums/gallery.enum';
import { InsertSection } from '../../../core/enums/insert-gallery.enum';
import { TextDirection } from '../../../core/enums/text-direction.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { InsertGalleryService } from '../../../core/services/insert-gallery/insert-gallery.service';
import { INSERT_ICONS_FOLDER } from '../../../shared/constants/insert-icons.constants';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import type { DesignThumb } from '../gallery-panel/types/gallery-panel.types';
import {
  DIAGRAMS,
  FIELD_ICONS,
  LANGUAGE_SECTIONS,
  NUMBER_FORMATS,
  NUMBER_PLACES,
  PART_DESIGNS,
  SECTION_LABELS,
  TEXT_BOX_DESIGNS,
  THEME_SECTIONS,
} from './insert-gallery.options';

/**
 * The Insert galleries in one dialog: cover pages, headers, footers, page numbers, text boxes,
 * icons, diagrams, signature fields and quick parts. Each choice shows a small preview in the
 * chosen language and colour theme; picking one inserts it and closes the dialog.
 */
@Component({
  selector: 'dc-wce-insert-gallery-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, EmptyState, Icon, NgTemplateOutlet, Segmented, TranslatePipe],
  templateUrl: './insert-gallery-dialog.component.html',
  styleUrl: './insert-gallery-dialog.component.scss',
})
export class InsertGalleryDialog {
  readonly closed = output<void>();
  protected readonly session = inject(EditorSessionService);
  protected readonly svc = inject(InsertGalleryService);
  protected readonly gallery = this.svc.gallery;
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);
  protected readonly Section = InsertSection;
  protected readonly Diagram = DiagramKind;
  protected readonly uiLang = this.i18n.dir === TextDirection.Rtl ? 'ar' : 'en';
  protected readonly iconsFolder = INSERT_ICONS_FOLDER;
  protected readonly partDesigns = PART_DESIGNS;
  protected readonly numberPlaces = NUMBER_PLACES;
  protected readonly textBoxes = TEXT_BOX_DESIGNS;
  protected readonly diagrams = DIAGRAMS;
  protected readonly fieldIcons = FIELD_ICONS;
  protected readonly fieldMeta = FIELD_META;

  protected readonly sections: SegmentOption<InsertSection>[] = Object.values(InsertSection)
    .filter(s => s !== InsertSection.Signature || this.session.features.signatures())
    .map(s => ({ value: s, label: this.t(SECTION_LABELS[s]), testId: 'insert-section-' + s }));
  protected readonly langs: SegmentOption<GalleryLangChoice>[] = [
    { value: GalleryLangChoice.Auto, label: this.t('WORD_EDITOR_GALLERY_LANG_AUTO'), testId: 'insert-lang-auto' },
    { value: GalleryLangChoice.Arabic, label: 'العربية', lang: 'ar', testId: 'insert-lang-ar' },
    { value: GalleryLangChoice.English, label: 'English', lang: 'en', testId: 'insert-lang-en' },
  ];
  protected readonly themeOptions: SegmentOption<string>[] = this.gallery.themes.map(t => ({
    value: t.id,
    label: t.name[this.uiLang],
    testId: 'insert-theme-' + t.id,
  }));
  protected readonly numberKinds: SegmentOption<PartKind>[] = [
    { value: 'header', label: this.t('WORD_EDITOR_INSERT_NUMBER_TOP'), testId: 'insert-number-top' },
    { value: 'footer', label: this.t('WORD_EDITOR_INSERT_NUMBER_BOTTOM'), testId: 'insert-number-bottom' },
  ];
  protected readonly numberFormats: SegmentOption<NumberFormat>[] = NUMBER_FORMATS.map(f => ({
    value: f.id,
    label: this.t(f.label),
    testId: 'insert-number-format-' + f.id,
  }));

  protected readonly numberKind = signal<PartKind>('footer');
  protected readonly numberFormat = signal(NumberFormat.PageOfTotal);
  protected readonly busyIcon = signal<string | null>(null);

  protected readonly showLang = computed(() => LANGUAGE_SECTIONS.includes(this.svc.section()));
  protected readonly showTheme = computed(() => THEME_SECTIONS.includes(this.svc.section()));
  protected readonly previewDir = computed(() => (this.gallery.lang() === GalleryLang.Ar ? 'rtl' : 'ltr'));
  protected readonly numberSample = computed(
    () => NUMBER_FORMATS.find(f => f.id === this.numberFormat())!.sample[this.gallery.lang()]
  );
  /** The theme's paper colours for the previews: data written into the document, not interface tokens. */
  protected readonly themeStyle = computed(() => {
    const t = this.gallery.theme();
    return {
      '--wce-design-primary': '#' + t.primary,
      '--wce-design-soft': '#' + t.soft,
      '--wce-design-line': '#' + t.line,
      '--wce-design-on-primary': '#' + t.onPrimary,
      '--wce-design-muted': '#' + t.muted,
    };
  });

  protected coverThumb(page: DesignedPage): DesignThumb[] {
    const lang = this.gallery.lang();
    const line = (part: DesignPart): DesignThumb => {
      if (part.kind === 'frame') return { kind: part.kind, text: '', inner: part.parts.map(line) };
      if (part.kind === 'table') return { kind: part.kind, text: '', cols: part.head.length, rows: part.rows.length + 1 };
      return { kind: part.kind, text: 'text' in part ? this.gallery.display(part.text[lang]) : '' };
    };
    return page.parts.map(line);
  }

  protected cells(n: number): number[] {
    return Array.from({ length: n }, (_, i) => i);
  }

  private done(ok: boolean): void {
    if (ok) this.closed.emit();
  }

  protected insertCover(id: string): void {
    this.done(this.svc.insertCover(id));
  }
  protected removeCover(): void {
    this.svc.removeCover();
    this.closed.emit();
  }
  protected applyPart(kind: PartKind, design: PartDesign): void {
    this.done(this.svc.applyPartDesign(kind, design));
  }
  protected removePart(kind: PartKind): void {
    this.svc.removePart(kind);
    this.closed.emit();
  }
  protected insertNumber(place: NumberPlace): void {
    this.done(this.svc.insertPageNumbers(this.numberKind(), place, this.numberFormat()));
  }
  protected removeNumbers(): void {
    this.svc.removePageNumbers();
    this.closed.emit();
  }
  protected insertTextBox(design: TextBoxDesign): void {
    this.done(this.svc.insertTextBox(design));
  }
  protected insertDiagram(kind: DiagramKind): void {
    this.done(this.svc.insertDiagram(kind));
  }
  protected async insertIcon(file: string): Promise<void> {
    if (this.busyIcon()) return;
    this.busyIcon.set(file);
    try {
      this.done(await this.svc.insertIcon(file));
    } finally {
      this.busyIcon.set(null);
    }
  }
  protected insertField(type: FieldType): void {
    this.done(this.svc.insertSignatureField(type));
  }
  protected insertSaved(id: string): void {
    this.gallery.insertSaved(id);
    this.closed.emit();
  }
  protected saveSelection(): void {
    this.closed.emit();
    this.gallery.beginSave();
  }
  protected openLibrary(): void {
    this.closed.emit();
    this.gallery.open(GalleryTab.Mine);
  }
}

import { BilingualText } from '../../../engine/building-blocks';
import type { FieldType } from '../../../engine/fields';
import { NumberFormat, NumberPlace, PartDesign } from '../../../engine/header-footer-designs.enum';
import { DiagramKind, TextBoxDesign } from '../../../engine/insert-shapes.enum';
import { InsertSection } from '../../../core/enums/insert-gallery.enum';
import { TranslationKey } from '../../../core/i18n/translation-key';
import { IconNameRef } from '../../../shared/ui/icon/icon-name.enum';

export interface NamedChoice<T> {
  id: T;
  name: BilingualText;
  description: BilingualText;
}

export const SECTION_LABELS: Record<InsertSection, TranslationKey> = {
  [InsertSection.Cover]: 'WORD_EDITOR_INSERT_COVER_PAGE',
  [InsertSection.Header]: 'WORD_EDITOR_HEADER',
  [InsertSection.Footer]: 'WORD_EDITOR_FOOTER',
  [InsertSection.PageNumber]: 'WORD_EDITOR_INSERT_SECTION_PAGE_NUMBER',
  [InsertSection.TextBox]: 'WORD_EDITOR_SHAPE_TEXTBOX',
  [InsertSection.Icons]: 'WORD_EDITOR_INSERT_ICONS',
  [InsertSection.Diagram]: 'WORD_EDITOR_INSERT_DIAGRAM',
  [InsertSection.Signature]: 'WORD_EDITOR_INSERT_SECTION_SIGNATURE',
  [InsertSection.QuickParts]: 'WORD_EDITOR_INSERT_QUICK_PARTS',
};

/** Sections whose content is written in a language, and those drawn in the colour theme. */
export const LANGUAGE_SECTIONS: readonly InsertSection[] = [
  InsertSection.Cover,
  InsertSection.Header,
  InsertSection.Footer,
  InsertSection.PageNumber,
  InsertSection.TextBox,
  InsertSection.Diagram,
];
export const THEME_SECTIONS: readonly InsertSection[] = [
  InsertSection.Cover,
  InsertSection.Header,
  InsertSection.Footer,
  InsertSection.TextBox,
  InsertSection.Icons,
  InsertSection.Diagram,
];

export const PART_DESIGNS: readonly NamedChoice<PartDesign>[] = [
  { id: PartDesign.Blank, name: { ar: 'فارغ', en: 'Blank' }, description: { ar: 'سطر فارغ تكتب فيه ما تشاء', en: 'An empty line to type into' } },
  { id: PartDesign.ThreeColumns, name: { ar: 'ثلاثة أعمدة', en: 'Three columns' }, description: { ar: 'اسم الشركة، عنوان العقد، ثم التاريخ أو رقم الصفحة', en: 'Company, agreement title, then the date or the page number' } },
  { id: PartDesign.Logo, name: { ar: 'مع مكان الشعار', en: 'With logo place' }, description: { ar: 'مكان للشعار بجانب اسم الشركة ورقم العقد', en: 'A logo place beside the company name and agreement number' } },
  { id: PartDesign.Rule, name: { ar: 'مع خط', en: 'With rule' }, description: { ar: 'نص قصير يفصله خط ملون عن الصفحة', en: 'A short text set off from the page by a coloured rule' } },
  { id: PartDesign.Band, name: { ar: 'شريط ملون', en: 'Colour band' }, description: { ar: 'شريط بلون السمة ونص أبيض', en: 'A band in the theme colour with white text' } },
  { id: PartDesign.PageNumber, name: { ar: 'مع رقم الصفحة', en: 'With page number' }, description: { ar: 'صفحة س من ص في الوسط مع خط رفيع', en: 'Page X of Y in the centre with a thin rule' } },
];

export const NUMBER_PLACES: readonly { id: NumberPlace; label: TranslationKey }[] = [
  { id: NumberPlace.Start, label: 'WORD_EDITOR_INSERT_NUMBER_START' },
  { id: NumberPlace.Center, label: 'WORD_EDITOR_INSERT_NUMBER_CENTER' },
  { id: NumberPlace.End, label: 'WORD_EDITOR_INSERT_NUMBER_END' },
];

export const NUMBER_FORMATS: readonly { id: NumberFormat; label: TranslationKey; sample: BilingualText }[] = [
  { id: NumberFormat.Plain, label: 'WORD_EDITOR_INSERT_NUMBER_PLAIN', sample: { ar: '1', en: '1' } },
  { id: NumberFormat.PageOfTotal, label: 'WORD_EDITOR_INSERT_NUMBER_OF_TOTAL', sample: { ar: 'صفحة 1 من 3', en: 'Page 1 of 3' } },
  { id: NumberFormat.Dashes, label: 'WORD_EDITOR_INSERT_NUMBER_DASHES', sample: { ar: '- 1 -', en: '- 1 -' } },
];

export const TEXT_BOX_DESIGNS: readonly NamedChoice<TextBoxDesign>[] = [
  { id: TextBoxDesign.Simple, name: { ar: 'مربع بسيط', en: 'Simple box' }, description: { ar: 'مربع أبيض بإطار رفيع', en: 'A white box with a thin outline' } },
  { id: TextBoxDesign.Quote, name: { ar: 'اقتباس', en: 'Quote' }, description: { ar: 'جملة بارزة في وسط الصفحة', en: 'A sentence that stands out in the middle of the page' } },
  { id: TextBoxDesign.Sidebar, name: { ar: 'شريط جانبي', en: 'Sidebar' }, description: { ar: 'عمود ملون على جانب الصفحة يلتف النص حوله', en: 'A coloured column at the side of the page that the text wraps around' } },
  { id: TextBoxDesign.Note, name: { ar: 'ملاحظة', en: 'Note' }, description: { ar: 'مربع ملاحظة بعنوان', en: 'A note box with a title' } },
];

export const DIAGRAMS: readonly NamedChoice<DiagramKind>[] = [
  { id: DiagramKind.List, name: { ar: 'قائمة', en: 'List' }, description: { ar: 'ثلاثة بنود فوق بعضها', en: 'Three items one above the other' } },
  { id: DiagramKind.Process, name: { ar: 'خطوات', en: 'Process' }, description: { ar: 'ثلاث خطوات متتابعة بأسهم', en: 'Three steps in a row joined by arrows' } },
  { id: DiagramKind.Cycle, name: { ar: 'دورة', en: 'Cycle' }, description: { ar: 'أربع مراحل تدور في حلقة', en: 'Four stages going round in a loop' } },
  { id: DiagramKind.Hierarchy, name: { ar: 'هيكل', en: 'Hierarchy' }, description: { ar: 'عنصر رئيسي وتحته ثلاثة', en: 'One item with three under it' } },
];

export const FIELD_ICONS: Partial<Record<FieldType, IconNameRef>> = {
  Signature: 'signature',
  Initials: 'initials',
  SignDate: 'calendar',
  Text: 'text',
  Checkbox: 'checkBox',
  Stamp: 'stamp',
};

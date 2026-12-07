import { PageTemplate } from '../../engine/building-blocks';
import { CONTRACT_GALLERY_PAGES } from './gallery-pages-contract.constants';

/** Whole pages for the ready-made content gallery; each goes on a page of its own. */
export const GALLERY_PAGES: readonly PageTemplate[] = [
  {
    id: 'cover',
    name: { ar: 'صفحة الغلاف', en: 'Cover page' },
    description: { ar: 'العنوان والطرفان والتاريخ ومكان للشعار', en: 'Title, parties, date and a spot for the logo' },
    parts: [
      { kind: 'logo', text: { ar: '[ مكان الشعار ]', en: '[ Logo ]' } },
      { kind: 'gap' },
      { kind: 'title', text: { ar: 'عقد رقم ({{contract.number}})', en: 'Agreement No. ({{contract.number}})' } },
      { kind: 'gap' },
      { kind: 'para', text: { ar: 'بين', en: 'Between' }, center: true },
      { kind: 'para', text: { ar: '{{first_party.name}}', en: '{{first_party.name}}' }, center: true, bold: true },
      { kind: 'para', text: { ar: 'و', en: 'and' }, center: true },
      { kind: 'para', text: { ar: '{{second_party.name}}', en: '{{second_party.name}}' }, center: true, bold: true },
      { kind: 'gap' },
      { kind: 'para', text: { ar: 'التاريخ: {{contract.date}}', en: 'Date: {{contract.date}}' }, center: true },
      { kind: 'para', text: { ar: '{{contract.city}} — المملكة العربية السعودية', en: '{{contract.city}}, Kingdom of Saudi Arabia' }, center: true },
    ],
  },
  {
    id: 'signatures',
    name: { ar: 'صفحة التوقيعات', en: 'Signature page' },
    description: { ar: 'جدول للطرفين: الطرف والاسم والصفة والتوقيع والتاريخ', en: 'A table for both parties: party, name, title, signature and date' },
    parts: [
      { kind: 'heading', text: { ar: 'التوقيعات', en: 'Signatures' } },
      {
        kind: 'para',
        text: {
          ar: 'وإثباتًا لما تقدم، وقّع الطرفان على هذا العقد بواسطة ممثليهما المفوضين في التاريخ المبيّن أدناه.',
          en: 'In witness whereof, the Parties have signed this Agreement through their duly authorised representatives on the date set out below.',
        },
      },
      {
        kind: 'signatures',
        header: [{ ar: '', en: '' }, { ar: 'الطرف الأول', en: 'First Party' }, { ar: 'الطرف الثاني', en: 'Second Party' }],
        rows: [
          { label: { ar: 'الطرف', en: 'Party' }, first: '{{first_party.name}}', second: '{{second_party.name}}' },
          { label: { ar: 'الاسم', en: 'Name' } },
          { label: { ar: 'الصفة', en: 'Title' } },
          { label: { ar: 'التوقيع', en: 'Signature' }, tall: true },
          { label: { ar: 'التاريخ', en: 'Date' } },
        ],
      },
    ],
  },
  {
    id: 'annex',
    name: { ar: 'صفحة ملحق', en: 'Annex page' },
    description: { ar: 'عنوان الملحق ونص يربطه بالعقد', en: 'An annex heading and text that ties it to the agreement' },
    parts: [
      { kind: 'heading', text: { ar: 'ملحق رقم (1): [عنوان الملحق]', en: 'Annex No. (1): [Annex title]' } },
      {
        kind: 'para',
        text: {
          ar: 'يُعدّ هذا الملحق جزءًا لا يتجزأ من العقد المبرم بين {{first_party.name}} و{{second_party.name}} بتاريخ {{contract.date}}، ويُقرأ معه.',
          en: 'This annex forms an integral part of the Agreement between {{first_party.name}} and {{second_party.name}} dated {{contract.date}} and shall be read together with it.',
        },
      },
      { kind: 'para', text: { ar: '[اكتب محتوى الملحق هنا]', en: '[Write the annex content here]' } },
    ],
  },
  {
    id: 'toc',
    name: { ar: 'صفحة جدول المحتويات', en: 'Table of contents page' },
    description: { ar: 'جدول محتويات من عناوين المستند، يُحدَّث من قائمة جدول المحتويات', en: "A table of contents from the document's headings, updated from the Contents menu" },
    parts: [
      { kind: 'title', text: { ar: 'جدول المحتويات', en: 'Table of Contents' } },
      { kind: 'toc' },
    ],
  },
  ...CONTRACT_GALLERY_PAGES,
];

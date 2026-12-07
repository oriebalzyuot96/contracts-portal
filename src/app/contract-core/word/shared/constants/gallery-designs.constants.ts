import { BilingualText } from '../../engine/building-blocks';
import { DesignedPage, DesignedTemplate, DesignPart, DesignTheme } from '../../engine/designed-blocks';

/**
 * Colour themes for the designed pages. These are paper colours, written into the document as
 * real hex colours (Word shows them as they are), so they are not interface tokens and stay the
 * same in the editor's dark theme.
 */
export const DESIGN_THEMES: readonly DesignTheme[] = [
  { id: 'indigo', name: { ar: 'نيلي', en: 'Indigo' }, primary: '3730A3', soft: 'EEF0FB', line: 'C7CBEF', onPrimary: 'FFFFFF', muted: '5B6475' },
  { id: 'teal', name: { ar: 'فيروزي', en: 'Teal' }, primary: '0F766E', soft: 'E6F4F2', line: 'A7D8D2', onPrimary: 'FFFFFF', muted: '4B5D5B' },
  { id: 'charcoal', name: { ar: 'فحمي', en: 'Charcoal' }, primary: '374151', soft: 'F1F2F4', line: 'C9CDD3', onPrimary: 'FFFFFF', muted: '5F6670' },
  { id: 'gold', name: { ar: 'ذهبي', en: 'Gold' }, primary: '8A6D1F', soft: 'F8F1DE', line: 'E3CF97', onPrimary: 'FFFFFF', muted: '6B5E3E' },
];

const PARTIES_BLOCK: readonly DesignPart[] = [
  { kind: 'para', text: { ar: 'بين', en: 'Between' }, center: true, muted: true },
  { kind: 'para', text: { ar: '{{first_party.name}}', en: '{{first_party.name}}' }, center: true, bold: true },
  { kind: 'para', text: { ar: '(«الطرف الأول»)', en: '(the "First Party")' }, center: true, muted: true, small: true },
  { kind: 'para', text: { ar: 'و', en: 'and' }, center: true, muted: true },
  { kind: 'para', text: { ar: '{{second_party.name}}', en: '{{second_party.name}}' }, center: true, bold: true },
  { kind: 'para', text: { ar: '(«الطرف الثاني»)', en: '(the "Second Party")' }, center: true, muted: true, small: true },
];

const SIGNATURE_PAGE_PARTS: readonly DesignPart[] = [
  { kind: 'heading', text: { ar: 'التوقيعات', en: 'Signatures' } },
  {
    kind: 'para',
    text: {
      ar: 'وإثباتًا لما تقدم، وقّع الطرفان على هذا العقد بواسطة ممثليهما المفوضين في التاريخ المبيّن أدناه.',
      en: 'In witness whereof, the Parties have signed this Agreement through their duly authorised representatives on the date set out below.',
    },
  },
  { kind: 'gap' },
  {
    kind: 'table',
    head: [{ ar: 'البيان', en: 'Item' }, { ar: 'الطرف الأول', en: 'First Party' }, { ar: 'الطرف الثاني', en: 'Second Party' }],
    rows: [
      [{ ar: 'الطرف', en: 'Party' }, '{{first_party.name}}', '{{second_party.name}}'],
      [{ ar: 'الاسم', en: 'Name' }, '', ''],
      [{ ar: 'الصفة', en: 'Title' }, '', ''],
      [{ ar: 'التوقيع', en: 'Signature' }, '', ''],
      [{ ar: 'الختم', en: 'Stamp' }, '', ''],
      [{ ar: 'التاريخ', en: 'Date' }, '{{contract.date}}', '{{contract.date}}'],
    ],
    tallRows: true,
  },
];

function coverFor(id: string, title: BilingualText): DesignedPage {
  return {
    id,
    name: title,
    description: { ar: 'غلاف مصمم', en: 'Designed cover' },
    parts: [
      { kind: 'band', text: { ar: '{{company.name}}', en: '{{company.name}}' } },
      { kind: 'logo', text: { ar: '[ مكان الشعار ]', en: '[ Logo ]' } },
      { kind: 'gap', large: true },
      { kind: 'title', text: title },
      { kind: 'subtitle', text: { ar: 'رقم العقد: {{contract.number}}', en: 'Agreement No. {{contract.number}}' } },
      { kind: 'rule' },
      ...PARTIES_BLOCK,
      { kind: 'gap', large: true },
      { kind: 'para', text: { ar: 'التاريخ: {{contract.date}}', en: 'Date: {{contract.date}}' }, center: true },
      { kind: 'para', text: { ar: '{{contract.city}} — المملكة العربية السعودية', en: '{{contract.city}}, Kingdom of Saudi Arabia' }, center: true, muted: true },
    ],
  };
}

const SIGNATURE_PAGE: DesignedPage = {
  id: 'designed-signatures',
  name: { ar: 'صفحة توقيعات منسقة', en: 'Styled signature page' },
  description: { ar: 'جدول توقيع للطرفين بترويسة ملونة وصفوف واسعة للتوقيع والختم', en: 'A two-party signing table with a coloured header and tall rows for signature and stamp' },
  parts: SIGNATURE_PAGE_PARTS,
};

/** Designed pages for the gallery; each goes on a page of its own. */
export const DESIGNED_PAGES: readonly DesignedPage[] = [
  {
    id: 'modern-cover',
    name: { ar: 'غلاف عصري', en: 'Modern cover' },
    description: { ar: 'شريط عنوان ملون وكتلة الطرفين والتاريخ ومكان للشعار', en: 'A coloured title band, the parties block, the date and a logo spot' },
    parts: coverFor('modern-cover', { ar: 'عقد {{contract.title}}', en: '{{contract.title}} Agreement' }).parts,
  },
  {
    id: 'classic-cover',
    name: { ar: 'غلاف كلاسيكي بإطار', en: 'Classic framed cover' },
    description: { ar: 'غلاف هادئ داخل إطار مزدوج', en: 'A quiet cover inside a double border frame' },
    parts: [
      {
        kind: 'frame',
        double: true,
        parts: [
          { kind: 'gap' },
          { kind: 'para', text: { ar: '{{company.name}}', en: '{{company.name}}' }, center: true, muted: true },
          { kind: 'gap', large: true },
          { kind: 'title', text: { ar: 'عقد {{contract.title}}', en: '{{contract.title}} Agreement' } },
          { kind: 'subtitle', text: { ar: 'رقم ({{contract.number}})', en: 'No. ({{contract.number}})' } },
          { kind: 'gap' },
          ...PARTIES_BLOCK,
          { kind: 'gap', large: true },
          { kind: 'para', text: { ar: 'حُرّر في {{contract.city}} بتاريخ {{contract.date}}', en: 'Made in {{contract.city}} on {{contract.date}}' }, center: true },
          { kind: 'gap' },
        ],
      },
    ],
  },
  {
    id: 'letterhead',
    name: { ar: 'ورقة رسمية', en: 'Letterhead' },
    description: { ar: 'ترويسة بالشعار واسم الشركة، وسطر تواصل في أسفل الصفحة', en: 'A header band with logo and company, and a contact line at the foot' },
    parts: [
      { kind: 'band', text: { ar: '{{company.name}}', en: '{{company.name}}' } },
      { kind: 'logo', text: { ar: '[ مكان الشعار ]', en: '[ Logo ]' } },
      { kind: 'para', text: { ar: 'التاريخ: {{contract.date}}', en: 'Date: {{contract.date}}' } },
      { kind: 'para', text: { ar: 'المرجع: {{contract.number}}', en: 'Ref.: {{contract.number}}' } },
      { kind: 'gap' },
      { kind: 'para', text: { ar: 'السادة / {{second_party.name}}', en: 'To: {{second_party.name}}' }, bold: true },
      { kind: 'para', text: { ar: 'السلام عليكم ورحمة الله وبركاته،', en: 'Dear Sir or Madam,' } },
      { kind: 'para', text: { ar: '[اكتب نص الخطاب هنا]', en: '[Write the letter here]' } },
      { kind: 'gap', large: true },
      { kind: 'para', text: { ar: 'وتفضلوا بقبول فائق الاحترام،', en: 'Yours faithfully,' } },
      { kind: 'para', text: { ar: '{{first_party.name}}', en: '{{first_party.name}}' }, bold: true },
      { kind: 'footer', text: { ar: '{{company.address}} · هاتف {{company.phone}} · {{company.email}}', en: '{{company.address}} · Tel. {{company.phone}} · {{company.email}}' } },
    ],
  },
  SIGNATURE_PAGE,
  {
    id: 'designed-annex',
    name: { ar: 'ملحق بجدول', en: 'Annex with schedule' },
    description: { ar: 'عنوان الملحق وجدول منسق للبنود', en: 'An annex heading and a styled schedule table' },
    parts: [
      { kind: 'heading', text: { ar: 'ملحق رقم (1): جدول الأعمال', en: 'Annex No. (1): Schedule of Works' } },
      {
        kind: 'para',
        text: {
          ar: 'يُعدّ هذا الملحق جزءًا لا يتجزأ من العقد المبرم بين {{first_party.name}} و{{second_party.name}} بتاريخ {{contract.date}}.',
          en: 'This annex forms an integral part of the Agreement between {{first_party.name}} and {{second_party.name}} dated {{contract.date}}.',
        },
      },
      {
        kind: 'table',
        head: [{ ar: 'م', en: 'No.' }, { ar: 'البند', en: 'Item' }, { ar: 'الوصف', en: 'Description' }, { ar: 'المدة', en: 'Duration' }],
        rows: [
          ['1', { ar: '[البند]', en: '[Item]' }, { ar: '[الوصف]', en: '[Description]' }, { ar: '[المدة]', en: '[Duration]' }],
          ['2', { ar: '[البند]', en: '[Item]' }, { ar: '[الوصف]', en: '[Description]' }, { ar: '[المدة]', en: '[Duration]' }],
          ['3', { ar: '[البند]', en: '[Item]' }, { ar: '[الوصف]', en: '[Description]' }, { ar: '[المدة]', en: '[Duration]' }],
          ['4', { ar: '[البند]', en: '[Item]' }, { ar: '[الوصف]', en: '[Description]' }, { ar: '[المدة]', en: '[Duration]' }],
        ],
      },
    ],
  },
  {
    id: 'designed-toc',
    name: { ar: 'جدول محتويات منسق', en: 'Styled contents page' },
    description: { ar: 'عنوان ملون وجدول محتويات من عناوين المستند', en: "A coloured heading and a table of contents from the document's headings" },
    parts: [
      { kind: 'band', text: { ar: 'جدول المحتويات', en: 'Table of Contents' } },
      { kind: 'toc' },
    ],
  },
  {
    id: 'quotation',
    name: { ar: 'عرض سعر وجدول أسعار', en: 'Quotation and price schedule' },
    description: { ar: 'البنود والكميات والأسعار وضريبة القيمة المضافة 15٪ والإجمالي', en: 'Items, quantities, prices, 15% VAT and the total' },
    parts: [
      { kind: 'band', text: { ar: 'عرض سعر', en: 'Quotation' } },
      { kind: 'para', text: { ar: 'رقم العرض: {{contract.number}} — التاريخ: {{contract.date}}', en: 'Quotation No. {{contract.number}} · Date: {{contract.date}}' } },
      { kind: 'para', text: { ar: 'مقدم إلى: {{second_party.name}}', en: 'Prepared for: {{second_party.name}}' }, bold: true },
      { kind: 'gap' },
      {
        kind: 'table',
        head: [{ ar: 'البند', en: 'Item' }, { ar: 'الكمية', en: 'Qty' }, { ar: 'سعر الوحدة (ر.س)', en: 'Unit price (SAR)' }, { ar: 'المبلغ (ر.س)', en: 'Amount (SAR)' }],
        rows: [
          [{ ar: '[البند الأول]', en: '[First item]' }, '1', '0.00', '0.00'],
          [{ ar: '[البند الثاني]', en: '[Second item]' }, '1', '0.00', '0.00'],
          [{ ar: '[البند الثالث]', en: '[Third item]' }, '1', '0.00', '0.00'],
          [{ ar: 'المجموع قبل الضريبة', en: 'Subtotal' }, '', '', '0.00'],
          [{ ar: 'ضريبة القيمة المضافة (15٪)', en: 'VAT (15%)' }, '', '', '0.00'],
          [{ ar: 'الإجمالي', en: 'Total' }, '', '', '{{contract.value}}'],
        ],
        totals: 3,
      },
      { kind: 'para', text: { ar: 'العرض ساري لمدة ثلاثين (30) يومًا من تاريخه.', en: 'This quotation is valid for thirty (30) days from its date.' }, muted: true, small: true },
    ],
  },
  {
    id: 'certificate',
    name: { ar: 'شهادة', en: 'Certificate' },
    description: { ar: 'نص في المنتصف داخل إطار', en: 'Centred text inside a frame' },
    parts: [
      {
        kind: 'frame',
        parts: [
          { kind: 'gap', large: true },
          { kind: 'title', text: { ar: 'شهادة', en: 'Certificate' } },
          { kind: 'subtitle', text: { ar: 'تشهد {{company.name}} بأن', en: '{{company.name}} certifies that' } },
          { kind: 'para', text: { ar: '{{second_party.name}}', en: '{{second_party.name}}' }, center: true, bold: true },
          { kind: 'para', text: { ar: '[اكتب نص الشهادة هنا]', en: '[Write the certificate text here]' }, center: true },
          { kind: 'gap', large: true },
          { kind: 'para', text: { ar: 'التاريخ: {{contract.date}}', en: 'Date: {{contract.date}}' }, center: true, muted: true },
          { kind: 'para', text: { ar: 'التوقيع: ____________________', en: 'Signature: ____________________' }, center: true },
          { kind: 'gap' },
        ],
      },
    ],
  },
];

/** Whole starter documents: a designed cover, numbered clauses from the clause library and the signature page. */
export const DESIGNED_TEMPLATES: readonly DesignedTemplate[] = [
  {
    id: 'lease',
    name: { ar: 'عقد إيجار', en: 'Lease contract' },
    description: { ar: 'غلاف وبنود الإيجار الأساسية وصفحة التوقيعات', en: 'A cover, the core lease clauses and the signature page' },
    cover: coverFor('lease-cover', { ar: 'عقد إيجار', en: 'Lease Contract' }),
    clauses: ['definitions', 'subject', 'term', 'payment', 'termination', 'force-majeure', 'notices', 'law-courts', 'entire-agreement', 'counterparts'],
    closing: SIGNATURE_PAGE,
  },
  {
    id: 'services',
    name: { ar: 'اتفاقية خدمات', en: 'Service agreement' },
    description: { ar: 'غلاف وبنود تقديم الخدمات والسرية والتحكيم وصفحة التوقيعات', en: 'A cover, service, confidentiality and arbitration clauses and the signature page' },
    cover: coverFor('services-cover', { ar: 'اتفاقية خدمات', en: 'Service Agreement' }),
    clauses: ['definitions', 'subject', 'term', 'payment', 'confidentiality', 'termination', 'force-majeure', 'notices', 'law-arbitration', 'amendments', 'entire-agreement', 'severability'],
    closing: SIGNATURE_PAGE,
  },
  {
    id: 'nda',
    name: { ar: 'اتفاقية عدم إفصاح', en: 'Non-disclosure agreement' },
    description: { ar: 'غلاف وبنود السرية ومدتها وصفحة التوقيعات', en: 'A cover, confidentiality clauses and their term, and the signature page' },
    cover: coverFor('nda-cover', { ar: 'اتفاقية عدم إفصاح', en: 'Non-Disclosure Agreement' }),
    clauses: ['definitions', 'confidentiality', 'term', 'termination', 'notices', 'law-courts', 'entire-agreement', 'severability', 'counterparts'],
    closing: SIGNATURE_PAGE,
  },
  {
    id: 'employment',
    name: { ar: 'عقد عمل', en: 'Employment contract' },
    description: { ar: 'غلاف وبنود العمل والأجر والسرية وصفحة التوقيعات', en: 'A cover, work, pay and confidentiality clauses and the signature page' },
    cover: coverFor('employment-cover', { ar: 'عقد عمل', en: 'Employment Contract' }),
    clauses: ['definitions', 'subject', 'term', 'payment', 'confidentiality', 'termination', 'notices', 'law-courts', 'amendments', 'entire-agreement'],
    closing: SIGNATURE_PAGE,
  },
];

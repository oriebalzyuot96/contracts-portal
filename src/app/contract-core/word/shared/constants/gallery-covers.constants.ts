import { BilingualText } from '../../engine/building-blocks';
import { DesignedPage, DesignPart } from '../../engine/designed-blocks';

const COMPANY: BilingualText = { ar: '{{company.name}}', en: '{{company.name}}' };
const TITLE: BilingualText = { ar: 'عقد {{contract.title}}', en: '{{contract.title}} Agreement' };
const NUMBER: BilingualText = { ar: 'رقم العقد: {{contract.number}}', en: 'Agreement No. {{contract.number}}' };
const DATE: BilingualText = { ar: 'التاريخ: {{contract.date}}', en: 'Date: {{contract.date}}' };
const PLACE: BilingualText = { ar: '{{contract.city}} — المملكة العربية السعودية', en: '{{contract.city}}, Kingdom of Saudi Arabia' };
const LOGO: BilingualText = { ar: '[ مكان الشعار ]', en: '[ Logo ]' };
const CONFIDENTIAL: BilingualText = { ar: 'سري وخاص', en: 'Private and confidential' };

const PARTIES: readonly DesignPart[] = [
  { kind: 'para', text: { ar: 'بين', en: 'Between' }, center: true, muted: true },
  { kind: 'para', text: { ar: '{{first_party.name}}', en: '{{first_party.name}}' }, center: true, bold: true },
  { kind: 'para', text: { ar: '(«الطرف الأول»)', en: '(the "First Party")' }, center: true, muted: true, small: true },
  { kind: 'para', text: { ar: 'و', en: 'and' }, center: true, muted: true },
  { kind: 'para', text: { ar: '{{second_party.name}}', en: '{{second_party.name}}' }, center: true, bold: true },
  { kind: 'para', text: { ar: '(«الطرف الثاني»)', en: '(the "Second Party")' }, center: true, muted: true, small: true },
];

const SUMMARY_TABLE: DesignPart = {
  kind: 'table',
  head: [{ ar: 'البيان', en: 'Item' }, { ar: 'التفاصيل', en: 'Details' }],
  rows: [
    [{ ar: 'رقم العقد', en: 'Agreement number' }, '{{contract.number}}'],
    [{ ar: 'الطرف الأول', en: 'First Party' }, '{{first_party.name}}'],
    [{ ar: 'الطرف الثاني', en: 'Second Party' }, '{{second_party.name}}'],
    [{ ar: 'التاريخ', en: 'Date' }, '{{contract.date}}'],
    [{ ar: 'المدينة', en: 'City' }, '{{contract.city}}'],
  ],
};

/** The covers of Insert > Cover Page. Each one fills the first page of the document. */
export const COVER_PAGES: readonly DesignedPage[] = [
  {
    id: 'cover-band',
    name: { ar: 'شريط عصري', en: 'Modern band' },
    description: { ar: 'شريط ملون باسم الشركة ثم العنوان والطرفان', en: 'A coloured company band, then the title and the parties' },
    parts: [
      { kind: 'band', text: COMPANY },
      { kind: 'logo', text: LOGO },
      { kind: 'gap', large: true },
      { kind: 'title', text: TITLE },
      { kind: 'subtitle', text: NUMBER },
      { kind: 'rule' },
      ...PARTIES,
      { kind: 'gap', large: true },
      { kind: 'para', text: DATE, center: true },
      { kind: 'para', text: PLACE, center: true, muted: true },
    ],
  },
  {
    id: 'cover-classic',
    name: { ar: 'إطار كلاسيكي', en: 'Classic frame' },
    description: { ar: 'غلاف هادئ داخل إطار مزدوج', en: 'A quiet cover inside a double frame' },
    parts: [
      {
        kind: 'frame',
        double: true,
        parts: [
          { kind: 'gap' },
          { kind: 'para', text: COMPANY, center: true, muted: true },
          { kind: 'gap', large: true },
          { kind: 'title', text: TITLE },
          { kind: 'subtitle', text: NUMBER },
          { kind: 'gap' },
          ...PARTIES,
          { kind: 'gap', large: true },
          { kind: 'para', text: DATE, center: true },
          { kind: 'gap' },
        ],
      },
    ],
  },
  {
    id: 'cover-minimal',
    name: { ar: 'بسيط', en: 'Minimal' },
    description: { ar: 'عنوان كبير وخط رفيع ومساحة بيضاء واسعة', en: 'A large title, a thin rule and generous white space' },
    parts: [
      { kind: 'gap', large: true },
      { kind: 'gap', large: true },
      { kind: 'title', text: TITLE },
      { kind: 'rule' },
      { kind: 'subtitle', text: NUMBER },
      { kind: 'gap', large: true },
      { kind: 'para', text: COMPANY, center: true, bold: true },
      { kind: 'para', text: DATE, center: true, muted: true },
    ],
  },
  {
    id: 'cover-banner',
    name: { ar: 'عنوان عريض', en: 'Title banner' },
    description: { ar: 'العنوان داخل شريط ملون عريض في وسط الصفحة', en: 'The title inside a wide coloured band in the middle of the page' },
    parts: [
      { kind: 'logo', text: LOGO },
      { kind: 'para', text: COMPANY, center: true, bold: true },
      { kind: 'gap', large: true },
      { kind: 'band', text: TITLE, large: true },
      { kind: 'subtitle', text: NUMBER },
      { kind: 'gap', large: true },
      ...PARTIES,
      { kind: 'footer', text: PLACE },
    ],
  },
  {
    id: 'cover-summary',
    name: { ar: 'ملخص العقد', en: 'Agreement summary' },
    description: { ar: 'العنوان فوق جدول يلخص بيانات العقد', en: 'The title above a table that sums up the agreement' },
    parts: [
      { kind: 'band', text: COMPANY },
      { kind: 'gap', large: true },
      { kind: 'title', text: TITLE },
      { kind: 'gap' },
      SUMMARY_TABLE,
      { kind: 'gap', large: true },
      { kind: 'footer', text: PLACE },
    ],
  },
  {
    id: 'cover-confidential',
    name: { ar: 'سري', en: 'Confidential' },
    description: { ar: 'غلاف بإشارة السرية أعلى الصفحة وأسفلها', en: 'A cover marked confidential at the top and the bottom' },
    parts: [
      { kind: 'band', text: CONFIDENTIAL },
      { kind: 'gap', large: true },
      { kind: 'para', text: COMPANY, center: true, muted: true },
      { kind: 'title', text: TITLE },
      { kind: 'subtitle', text: NUMBER },
      { kind: 'rule' },
      ...PARTIES,
      { kind: 'gap', large: true },
      { kind: 'para', text: DATE, center: true },
      { kind: 'footer', text: CONFIDENTIAL },
    ],
  },
  {
    id: 'cover-framed',
    name: { ar: 'إطار وشعار', en: 'Frame with logo' },
    description: { ar: 'إطار واحد يحيط بالشعار والعنوان والتاريخ', en: 'A single frame around the logo, the title and the date' },
    parts: [
      {
        kind: 'frame',
        parts: [
          { kind: 'logo', text: LOGO },
          { kind: 'gap', large: true },
          { kind: 'title', text: TITLE },
          { kind: 'rule' },
          { kind: 'subtitle', text: NUMBER },
          { kind: 'gap', large: true },
          { kind: 'para', text: COMPANY, center: true, bold: true },
          { kind: 'para', text: DATE, center: true, muted: true },
          { kind: 'gap' },
        ],
      },
    ],
  },
  {
    id: 'cover-letterhead',
    name: { ar: 'ترويسة الشركة', en: 'Company letterhead' },
    description: { ar: 'اسم الشركة وخط في الأعلى ثم العنوان والطرفان', en: 'The company name and a rule at the top, then the title and the parties' },
    parts: [
      { kind: 'heading', text: COMPANY },
      { kind: 'para', text: PLACE, muted: true, small: true },
      { kind: 'gap', large: true },
      { kind: 'title', text: TITLE },
      { kind: 'subtitle', text: NUMBER },
      { kind: 'gap' },
      ...PARTIES,
      { kind: 'gap', large: true },
      { kind: 'footer', text: DATE },
    ],
  },
  {
    id: 'cover-proposal',
    name: { ar: 'عرض', en: 'Proposal' },
    description: { ar: 'شريط عريض بالعنوان في الأعلى وبيانات الجهة المقدمة في الأسفل', en: 'A wide title band at the top and the presenter details at the bottom' },
    parts: [
      { kind: 'band', text: TITLE, large: true },
      { kind: 'subtitle', text: NUMBER },
      { kind: 'gap', large: true },
      { kind: 'logo', text: LOGO },
      { kind: 'gap', large: true },
      { kind: 'para', text: { ar: 'مقدم من', en: 'Presented by' }, center: true, muted: true },
      { kind: 'para', text: COMPANY, center: true, bold: true },
      { kind: 'para', text: DATE, center: true },
      { kind: 'footer', text: PLACE },
    ],
  },
];

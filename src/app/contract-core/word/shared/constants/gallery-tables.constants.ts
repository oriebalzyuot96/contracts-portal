import { BilingualText } from '../../engine/building-blocks';
import { DesignedTable, TableDesignLook } from '../../engine/designed-tables';

/** The table designs offered, with their names in both languages. */
export const TABLE_LOOKS: readonly { id: TableDesignLook; name: BilingualText }[] = [
  { id: TableDesignLook.Banded, name: { ar: 'صفوف متناوبة', en: 'Banded' } },
  { id: TableDesignLook.Grid, name: { ar: 'شبكة', en: 'Grid' } },
  { id: TableDesignLook.Lines, name: { ar: 'خطوط أفقية', en: 'Lines' } },
  { id: TableDesignLook.Band, name: { ar: 'شريط ملون', en: 'Colour band' } },
  { id: TableDesignLook.Boxed, name: { ar: 'إطار', en: 'Boxed' } },
  { id: TableDesignLook.Minimal, name: { ar: 'بسيط', en: 'Minimal' } },
];

/** Ready tables for contracts, each inserted in the chosen design, theme and language. */
export const DESIGNED_TABLES: readonly DesignedTable[] = [
  {
    id: 'payment-schedule',
    name: { ar: 'جدول الدفعات', en: 'Payment schedule' },
    description: { ar: 'الدفعات ومبالغها وتواريخ استحقاقها والإجمالي', en: 'Instalments, their amounts and due dates, and the total' },
    head: [{ ar: 'رقم الدفعة', en: 'Instalment' }, { ar: 'تاريخ الاستحقاق', en: 'Due date' }, { ar: 'المبلغ (ر.س)', en: 'Amount (SAR)' }, { ar: 'الحالة', en: 'Status' }],
    rows: [
      ['1', '____/____/______', '0.00', { ar: 'مستحقة', en: 'Due' }],
      ['2', '____/____/______', '0.00', { ar: 'مستحقة', en: 'Due' }],
      ['3', '____/____/______', '0.00', { ar: 'مستحقة', en: 'Due' }],
      [{ ar: 'الإجمالي', en: 'Total' }, '', '{{contract.value}}', ''],
    ],
    totals: 1,
  },
  {
    id: 'price-items',
    name: { ar: 'جدول البنود والأسعار', en: 'Items and prices' },
    description: { ar: 'البنود والكميات وأسعار الوحدات وضريبة القيمة المضافة', en: 'Items, quantities, unit prices and VAT' },
    head: [{ ar: 'البند', en: 'Item' }, { ar: 'الوصف', en: 'Description' }, { ar: 'الكمية', en: 'Qty' }, { ar: 'سعر الوحدة', en: 'Unit price' }, { ar: 'الإجمالي', en: 'Total' }],
    rows: [
      ['1', { ar: '[وصف البند]', en: '[Item description]' }, '1', '0.00', '0.00'],
      ['2', { ar: '[وصف البند]', en: '[Item description]' }, '1', '0.00', '0.00'],
      ['3', { ar: '[وصف البند]', en: '[Item description]' }, '1', '0.00', '0.00'],
      [{ ar: 'ضريبة القيمة المضافة (15٪)', en: 'VAT (15%)' }, '', '', '', '0.00'],
      [{ ar: 'الإجمالي', en: 'Total' }, '', '', '', '0.00'],
    ],
    totals: 2,
  },
  {
    id: 'parties-details',
    name: { ar: 'بيانات الأطراف', en: 'Parties details' },
    description: { ar: 'اسم كل طرف وسجله وعنوانه وممثله', en: "Each party's name, registration, address and representative" },
    head: [{ ar: 'البيان', en: 'Detail' }, { ar: 'الطرف الأول', en: 'First party' }, { ar: 'الطرف الثاني', en: 'Second party' }],
    rows: [
      [{ ar: 'الاسم', en: 'Name' }, '{{first_party.name}}', '{{second_party.name}}'],
      [{ ar: 'السجل التجاري / الهوية', en: 'CR / ID no.' }, '', ''],
      [{ ar: 'العنوان', en: 'Address' }, '', ''],
      [{ ar: 'الممثل النظامي', en: 'Representative' }, '', ''],
      [{ ar: 'البريد الإلكتروني', en: 'E-mail' }, '', ''],
    ],
  },
  {
    id: 'deliverables',
    name: { ar: 'المراحل والمخرجات', en: 'Phases and deliverables' },
    description: { ar: 'مراحل التنفيذ ومخرجات كل مرحلة ومواعيدها', en: 'Delivery phases, what each delivers and when' },
    head: [{ ar: 'المرحلة', en: 'Phase' }, { ar: 'المخرجات', en: 'Deliverables' }, { ar: 'تاريخ البدء', en: 'Start' }, { ar: 'تاريخ الانتهاء', en: 'End' }],
    rows: [
      [{ ar: 'التخطيط', en: 'Planning' }, '', '', ''],
      [{ ar: 'التنفيذ', en: 'Delivery' }, '', '', ''],
      [{ ar: 'الاختبار', en: 'Testing' }, '', '', ''],
      [{ ar: 'التسليم', en: 'Handover' }, '', '', ''],
    ],
  },
  {
    id: 'obligations',
    name: { ar: 'مصفوفة الالتزامات', en: 'Obligations matrix' },
    description: { ar: 'كل التزام ومن المسؤول عنه وموعده', en: 'Each obligation, who owns it and when it is due' },
    head: [{ ar: 'الالتزام', en: 'Obligation' }, { ar: 'المسؤول', en: 'Owner' }, { ar: 'الموعد', en: 'Due' }, { ar: 'ملاحظات', en: 'Notes' }],
    rows: [
      [{ ar: '[الالتزام الأول]', en: '[First obligation]' }, { ar: 'الطرف الأول', en: 'First party' }, '', ''],
      [{ ar: '[الالتزام الثاني]', en: '[Second obligation]' }, { ar: 'الطرف الثاني', en: 'Second party' }, '', ''],
      [{ ar: '[الالتزام الثالث]', en: '[Third obligation]' }, { ar: 'الطرفان', en: 'Both parties' }, '', ''],
    ],
  },
  {
    id: 'comparison',
    name: { ar: 'مقارنة', en: 'Comparison' },
    description: { ar: 'معايير وخيارات جنبًا إلى جنب', en: 'Criteria and options side by side' },
    head: [{ ar: 'المعيار', en: 'Criterion' }, { ar: 'الخيار أ', en: 'Option A' }, { ar: 'الخيار ب', en: 'Option B' }, { ar: 'الخيار ج', en: 'Option C' }],
    rows: [
      [{ ar: 'السعر', en: 'Price' }, '', '', ''],
      [{ ar: 'المدة', en: 'Duration' }, '', '', ''],
      [{ ar: 'الضمان', en: 'Warranty' }, '', '', ''],
      [{ ar: 'الدعم', en: 'Support' }, '', '', ''],
    ],
  },
  {
    id: 'contacts',
    name: { ar: 'جهات الاتصال', en: 'Contacts' },
    description: { ar: 'أسماء ممثلي الأطراف ومناصبهم ووسائل التواصل', en: "The parties' contacts, their roles and how to reach them" },
    head: [{ ar: 'الاسم', en: 'Name' }, { ar: 'المنصب', en: 'Role' }, { ar: 'البريد الإلكتروني', en: 'E-mail' }, { ar: 'الجوال', en: 'Mobile' }],
    rows: [
      ['', '', '', ''],
      ['', '', '', ''],
      ['', '', '', ''],
    ],
  },
  {
    id: 'signatures',
    name: { ar: 'جدول التوقيعات', en: 'Signatures' },
    description: { ar: 'صف واسع لتوقيع كل طرف وتاريخه', en: 'A tall row for each party to sign and date' },
    head: [{ ar: 'الطرف', en: 'Party' }, { ar: 'الاسم', en: 'Name' }, { ar: 'التوقيع', en: 'Signature' }, { ar: 'التاريخ', en: 'Date' }],
    rows: [
      [{ ar: 'الطرف الأول', en: 'First party' }, '{{first_party.name}}', '', ''],
      [{ ar: 'الطرف الثاني', en: 'Second party' }, '{{second_party.name}}', '', ''],
    ],
    tallRows: true,
  },
];

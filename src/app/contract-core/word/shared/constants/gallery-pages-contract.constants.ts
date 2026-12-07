import { PageTemplate } from '../../engine/building-blocks';

/** Contract pages of the ready-made content gallery, listed after the general pages. */
export const CONTRACT_GALLERY_PAGES: readonly PageTemplate[] = [
  {
    id: 'parties',
    name: { ar: 'صفحة أطراف العقد', en: 'Contract parties page' },
    description: { ar: 'بيانات الطرفين: الاسم والسجل التجاري والعنوان والممثل', en: 'Details of both parties: name, commercial registration, address and representative' },
    parts: [
      { kind: 'heading', text: { ar: 'أطراف العقد', en: 'Parties to the Agreement' } },
      {
        kind: 'para',
        text: {
          ar: 'أُبرم هذا العقد في مدينة {{contract.city}} بتاريخ {{contract.date}} بين كلٍّ من:',
          en: 'This Agreement is made in {{contract.city}} on {{contract.date}} between:',
        },
      },
      {
        kind: 'signatures',
        header: [{ ar: 'البيان', en: 'Detail' }, { ar: 'الطرف الأول', en: 'First Party' }, { ar: 'الطرف الثاني', en: 'Second Party' }],
        rows: [
          { label: { ar: 'الاسم', en: 'Name' }, first: '{{first_party.name}}', second: '{{second_party.name}}' },
          { label: { ar: 'رقم السجل التجاري / الهوية', en: 'CR / ID number' }, first: '{{first_party.cr_number}}', second: '{{second_party.cr_number}}' },
          { label: { ar: 'العنوان الوطني', en: 'National address' }, first: '{{first_party.address}}', second: '{{second_party.address}}' },
          { label: { ar: 'البريد الإلكتروني', en: 'Email' }, first: '{{first_party.email}}', second: '{{second_party.email}}' },
          { label: { ar: 'يمثله', en: 'Represented by' } },
          { label: { ar: 'بصفته', en: 'Capacity' } },
        ],
      },
      {
        kind: 'para',
        text: {
          ar: 'ويُشار إلى الطرف الأول والطرف الثاني مجتمعَين بـ"الطرفين" ومنفردَين بـ"الطرف"، وقد أقرّ الطرفان بأهليتهما المعتبرة شرعًا ونظامًا للتعاقد.',
          en: 'The First Party and the Second Party are together the "Parties" and each a "Party", and each declares that it has full legal capacity to enter into this Agreement.',
        },
      },
    ],
  },
  {
    id: 'definitions',
    name: { ar: 'صفحة التعريفات', en: 'Definitions page' },
    description: { ar: 'معاني الكلمات والعبارات المستخدمة في العقد', en: 'The meaning of the words and phrases used in the agreement' },
    parts: [
      { kind: 'heading', text: { ar: 'التعريفات', en: 'Definitions' } },
      {
        kind: 'para',
        text: {
          ar: 'يكون للكلمات والعبارات الآتية، أينما وردت في هذا العقد، المعاني المبيّنة أمام كلٍّ منها ما لم يقتضِ السياق خلاف ذلك:',
          en: 'The following words and phrases, wherever used in this Agreement, have the meanings set out against them unless the context requires otherwise:',
        },
      },
      { kind: 'para', text: { ar: 'العقد: هذا العقد وملاحقه وأي تعديل يتفق عليه الطرفان كتابةً.', en: 'Agreement: this agreement, its annexes and any amendment agreed by the Parties in writing.' } },
      { kind: 'para', text: { ar: 'الأعمال: الأعمال والخدمات المتفق عليها والمبيّنة في نطاق العمل.', en: 'Works: the works and services agreed and described in the scope of work.' } },
      { kind: 'para', text: { ar: 'قيمة العقد: المبلغ الإجمالي البالغ {{contract.value}} ريال سعودي شاملًا ضريبة القيمة المضافة.', en: 'Contract Value: the total sum of SAR {{contract.value}}, inclusive of value added tax.' } },
      { kind: 'para', text: { ar: 'مدة العقد: من {{contract.start_date}} إلى {{contract.end_date}}.', en: 'Term: from {{contract.start_date}} to {{contract.end_date}}.' } },
      { kind: 'para', text: { ar: 'يوم عمل: أي يوم عدا الجمعة والسبت والعطلات الرسمية في المملكة العربية السعودية.', en: 'Business Day: a day other than a Friday, a Saturday or an official holiday in the Kingdom of Saudi Arabia.' } },
      { kind: 'para', text: { ar: '[أضف تعريفات أخرى هنا]', en: '[Add further definitions here]' } },
    ],
  },
  {
    id: 'payment-schedule',
    name: { ar: 'صفحة جدول الدفعات', en: 'Payment schedule page' },
    description: { ar: 'جدول بالدفعات ومبالغها ومواعيد استحقاقها', en: 'A table of the instalments, their amounts and due dates' },
    parts: [
      { kind: 'heading', text: { ar: 'جدول الدفعات', en: 'Payment Schedule' } },
      {
        kind: 'para',
        text: {
          ar: 'يلتزم {{second_party.name}} بسداد قيمة العقد البالغة {{contract.value}} ريال سعودي وفق الدفعات الآتية:',
          en: '{{second_party.name}} shall pay the Contract Value of SAR {{contract.value}} in the following instalments:',
        },
      },
      {
        kind: 'signatures',
        header: [{ ar: 'الدفعة', en: 'Instalment' }, { ar: 'المبلغ (ريال سعودي)', en: 'Amount (SAR)' }, { ar: 'تاريخ الاستحقاق', en: 'Due date' }],
        rows: [
          { label: { ar: 'الدفعة الأولى (مقدمة)', en: 'First (advance)' }, first: '{{payment_1.amount}}', second: '{{payment_1.due_date}}' },
          { label: { ar: 'الدفعة الثانية', en: 'Second' }, first: '{{payment_2.amount}}', second: '{{payment_2.due_date}}' },
          { label: { ar: 'الدفعة الثالثة', en: 'Third' }, first: '{{payment_3.amount}}', second: '{{payment_3.due_date}}' },
          { label: { ar: 'الدفعة النهائية', en: 'Final' }, first: '{{payment_4.amount}}', second: '{{payment_4.due_date}}' },
          { label: { ar: 'الإجمالي', en: 'Total' }, first: '{{contract.value}}' },
        ],
      },
      {
        kind: 'para',
        text: {
          ar: 'تُسدَّد الدفعات بتحويل بنكي إلى حساب الطرف الأول خلال (15) يوم عمل من تاريخ استلام الفاتورة الضريبية.',
          en: "Instalments are paid by bank transfer to the First Party's account within (15) Business Days of receipt of the tax invoice.",
        },
      },
    ],
  },
  {
    id: 'terms',
    name: { ar: 'صفحة الشروط والأحكام', en: 'Terms and conditions page' },
    description: { ar: 'الشروط العامة: الالتزامات والقانون الواجب التطبيق وتسوية النزاعات', en: 'General terms: obligations, governing law and dispute resolution' },
    parts: [
      { kind: 'heading', text: { ar: 'الشروط والأحكام العامة', en: 'General Terms and Conditions' } },
      { kind: 'para', text: { ar: '1. يلتزم كل طرف بتنفيذ التزاماته بموجب هذا العقد بحسن نية ووفق الأصول المهنية المتعارف عليها.', en: '1. Each Party shall perform its obligations under this Agreement in good faith and in line with recognised professional practice.' } },
      { kind: 'para', text: { ar: '2. لا يجوز لأي طرف التنازل عن حقوقه أو التزاماته لغيره إلا بموافقة كتابية مسبقة من الطرف الآخر.', en: '2. Neither Party may assign its rights or obligations without the prior written consent of the other Party.' } },
      { kind: 'para', text: { ar: '3. لا يُعتدّ بأي تعديل على هذا العقد ما لم يكن مكتوبًا وموقّعًا من الطرفين.', en: '3. No amendment to this Agreement is valid unless made in writing and signed by both Parties.' } },
      { kind: 'para', text: { ar: '4. يخضع هذا العقد للأنظمة المعمول بها في المملكة العربية السعودية ويُفسَّر وفقًا لها.', en: '4. This Agreement is governed by and construed in accordance with the laws of the Kingdom of Saudi Arabia.' } },
      { kind: 'para', text: { ar: '5. يُسوّى أي نزاع ينشأ عن هذا العقد وديًّا، فإن تعذّر ذلك خلال (30) يومًا يُحال إلى المحكمة المختصة في مدينة {{contract.city}}.', en: '5. Any dispute arising from this Agreement shall be settled amicably, failing which within (30) days it shall be referred to the competent court in {{contract.city}}.' } },
      { kind: 'para', text: { ar: '6. حُرّر هذا العقد باللغتين العربية والإنجليزية، وفي حال الاختلاف يُعتمد النص العربي.', en: '6. This Agreement is made in Arabic and English; in case of any difference the Arabic text prevails.' } },
    ],
  },
  {
    id: 'witnesses',
    name: { ar: 'صفحة الشهود', en: 'Witnesses page' },
    description: { ar: 'جدول لشاهدين: الاسم ورقم الهوية والتوقيع', en: 'A table for two witnesses: name, ID number and signature' },
    parts: [
      { kind: 'heading', text: { ar: 'الشهود', en: 'Witnesses' } },
      {
        kind: 'para',
        text: {
          ar: 'شهد على توقيع الطرفين على هذا العقد كلٌّ من الشاهدين المذكورين أدناه:',
          en: 'The signing of this Agreement by the Parties was witnessed by the witnesses named below:',
        },
      },
      {
        kind: 'signatures',
        header: [{ ar: '', en: '' }, { ar: 'الشاهد الأول', en: 'First Witness' }, { ar: 'الشاهد الثاني', en: 'Second Witness' }],
        rows: [
          { label: { ar: 'الاسم', en: 'Name' } },
          { label: { ar: 'رقم الهوية الوطنية / الإقامة', en: 'National ID / Iqama' } },
          { label: { ar: 'رقم الجوال', en: 'Mobile' } },
          { label: { ar: 'التوقيع', en: 'Signature' }, tall: true },
          { label: { ar: 'التاريخ', en: 'Date' }, first: '{{contract.date}}', second: '{{contract.date}}' },
        ],
      },
    ],
  },
  {
    id: 'delivery-receipt',
    name: { ar: 'محضر استلام', en: 'Delivery receipt' },
    description: { ar: 'إقرار باستلام الأعمال أو المواد مع خانات الاستلام والتسليم', en: 'An acknowledgement that works or goods were received, with handover and receipt boxes' },
    parts: [
      { kind: 'title', text: { ar: 'محضر استلام', en: 'Delivery Receipt' } },
      { kind: 'para', text: { ar: 'مرجع العقد: {{contract.number}} — التاريخ: {{contract.date}}', en: 'Agreement reference: {{contract.number}}, date: {{contract.date}}' }, center: true },
      { kind: 'gap' },
      {
        kind: 'para',
        text: {
          ar: 'يقرّ {{second_party.name}} بأنه استلم من {{first_party.name}} الأعمال / المواد المبيّنة أدناه كاملةً وبحالة سليمة ومطابقة للمواصفات المتفق عليها.',
          en: '{{second_party.name}} acknowledges receipt from {{first_party.name}} of the works / goods listed below, complete, in good condition and to the agreed specifications.',
        },
      },
      { kind: 'para', text: { ar: '[وصف الأعمال أو المواد المستلمة وكمياتها]', en: '[Description and quantities of the works or goods received]' } },
      { kind: 'para', text: { ar: 'الملاحظات: [لا توجد]', en: 'Remarks: [None]' } },
      {
        kind: 'signatures',
        header: [{ ar: '', en: '' }, { ar: 'المُسلِّم', en: 'Delivered by' }, { ar: 'المُستلِم', en: 'Received by' }],
        rows: [
          { label: { ar: 'الجهة', en: 'Party' }, first: '{{first_party.name}}', second: '{{second_party.name}}' },
          { label: { ar: 'الاسم', en: 'Name' } },
          { label: { ar: 'التوقيع', en: 'Signature' }, tall: true },
          { label: { ar: 'التاريخ', en: 'Date' } },
        ],
      },
    ],
  },
  {
    id: 'confidentiality',
    name: { ar: 'صفحة عدم الإفصاح', en: 'Non-disclosure page' },
    description: { ar: 'التزام الطرفين بسرية المعلومات ومدته واستثناءاته', en: 'Both parties keep information confidential, for how long, and the exceptions' },
    parts: [
      { kind: 'heading', text: { ar: 'السرية وعدم الإفصاح', en: 'Confidentiality and Non-Disclosure' } },
      { kind: 'para', text: { ar: '1. يلتزم كل طرف بالمحافظة على سرية جميع المعلومات التي يطّلع عليها بسبب هذا العقد، وعدم الإفصاح عنها لأي طرف ثالث أو استخدامها لغير أغراض العقد.', en: '1. Each Party shall keep confidential all information it receives because of this Agreement, and shall not disclose it to any third party or use it for any purpose other than this Agreement.' } },
      { kind: 'para', text: { ar: '2. لا يشمل هذا الالتزام المعلومات المتاحة للعامة دون إخلال من الطرف المتلقي، أو التي يُطلب الإفصاح عنها بموجب نظام أو أمر من جهة مختصة.', en: '2. This obligation does not cover information that is public through no fault of the receiving Party, or that must be disclosed by law or by order of a competent authority.' } },
      { kind: 'para', text: { ar: '3. يلتزم كل طرف عند انتهاء العقد بإعادة المعلومات السرية أو إتلافها بناءً على طلب الطرف الآخر.', en: '3. On expiry of this Agreement each Party shall return or destroy the confidential information at the request of the other Party.' } },
      { kind: 'para', text: { ar: '4. يبقى هذا الالتزام ساريًا مدة (5) سنوات من تاريخ انتهاء العقد أو إنهائه.', en: '4. This obligation survives for (5) years after the expiry or termination of this Agreement.' } },
      { kind: 'para', text: { ar: '5. تُراعى أحكام نظام حماية البيانات الشخصية في المملكة العربية السعودية عند معالجة أي بيانات شخصية.', en: '5. Any personal data shall be processed in accordance with the Personal Data Protection Law of the Kingdom of Saudi Arabia.' } },
    ],
  },
  {
    id: 'termination',
    name: { ar: 'صفحة إنهاء العقد', en: 'Termination page' },
    description: { ar: 'حالات الإنهاء والإشعار وآثار الإنهاء', en: 'When the agreement may be terminated, notice, and the effects of termination' },
    parts: [
      { kind: 'heading', text: { ar: 'إنهاء العقد', en: 'Termination' } },
      { kind: 'para', text: { ar: '1. يجوز لأي طرف إنهاء هذا العقد بإشعار كتابي مدته (30) يومًا إذا أخلّ الطرف الآخر بأي من التزاماته ولم يعالج الإخلال خلال مدة الإشعار.', en: '1. Either Party may terminate this Agreement on (30) days\' written notice if the other Party breaches any of its obligations and fails to remedy the breach within the notice period.' } },
      { kind: 'para', text: { ar: '2. يجوز لأي طرف إنهاء العقد فورًا إذا أُعلن إفلاس الطرف الآخر أو صدر قرار بتصفيته.', en: '2. Either Party may terminate this Agreement at once if the other Party is declared bankrupt or an order is made for its liquidation.' } },
      { kind: 'para', text: { ar: '3. يجوز إنهاء العقد باتفاق الطرفين كتابةً في أي وقت.', en: '3. The Parties may terminate this Agreement by written agreement at any time.' } },
      { kind: 'para', text: { ar: '4. لا يُخلّ الإنهاء بالحقوق والالتزامات المستحقة قبل تاريخه، ويلتزم {{second_party.name}} بسداد قيمة الأعمال المنجزة حتى تاريخ الإنهاء.', en: '4. Termination does not affect rights and obligations accrued before it, and {{second_party.name}} shall pay for the works completed up to the termination date.' } },
      { kind: 'para', text: { ar: '5. تبقى أحكام السرية وتسوية النزاعات سارية بعد الإنهاء.', en: '5. The confidentiality and dispute resolution provisions survive termination.' } },
    ],
  },
  {
    id: 'quotation',
    name: { ar: 'صفحة عرض سعر', en: 'Price quotation page' },
    description: { ar: 'عرض سعر بالبنود والمبالغ والضريبة ومدة صلاحية العرض', en: 'A quotation with items, amounts, tax and how long the offer is valid' },
    parts: [
      { kind: 'title', text: { ar: 'عرض سعر', en: 'Price Quotation' } },
      { kind: 'para', text: { ar: 'رقم العرض: {{contract.number}} — التاريخ: {{contract.date}}', en: 'Quotation No.: {{contract.number}}, date: {{contract.date}}' }, center: true },
      { kind: 'gap' },
      { kind: 'para', text: { ar: 'السادة / {{second_party.name}} المحترمين', en: 'To: {{second_party.name}}' }, bold: true },
      {
        kind: 'para',
        text: {
          ar: 'يسرّ {{company.name}} أن تقدّم لكم عرض السعر الآتي:',
          en: '{{company.name}} is pleased to submit the following quotation:',
        },
      },
      {
        kind: 'signatures',
        header: [{ ar: 'البند', en: 'Item' }, { ar: 'الكمية', en: 'Quantity' }, { ar: 'المبلغ (ريال سعودي)', en: 'Amount (SAR)' }],
        rows: [
          { label: { ar: '[البند الأول]', en: '[First item]' } },
          { label: { ar: '[البند الثاني]', en: '[Second item]' } },
          { label: { ar: 'ضريبة القيمة المضافة (15%)', en: 'VAT (15%)' } },
          { label: { ar: 'الإجمالي', en: 'Total' }, second: '{{contract.value}}' },
        ],
      },
      { kind: 'para', text: { ar: 'صلاحية العرض: (30) يومًا من تاريخه.', en: 'This quotation is valid for (30) days from its date.' } },
      { kind: 'para', text: { ar: 'للتواصل: {{company.phone}} — {{company.email}}', en: 'Contact: {{company.phone}}, {{company.email}}' } },
    ],
  },
  {
    id: 'closing',
    name: { ar: 'صفحة ختامية', en: 'Closing page' },
    description: { ar: 'صفحة الغلاف الخلفي: عدد النسخ وبيانات التواصل', en: 'A back cover: number of copies and contact details' },
    parts: [
      { kind: 'gap' },
      { kind: 'gap' },
      {
        kind: 'para',
        text: {
          ar: 'حُرّر هذا العقد من نسختين أصليتين، تسلّم كل طرف نسخة منهما للعمل بموجبها.',
          en: 'This Agreement is made in two originals, one delivered to each Party to act upon.',
        },
        center: true,
      },
      { kind: 'gap' },
      { kind: 'para', text: { ar: 'والله الموفق،', en: 'With best regards,' }, center: true },
      { kind: 'gap' },
      { kind: 'logo', text: { ar: '[ مكان الشعار ]', en: '[ Logo ]' } },
      { kind: 'para', text: { ar: '{{company.name}}', en: '{{company.name}}' }, center: true, bold: true },
      { kind: 'para', text: { ar: '{{company.address}}', en: '{{company.address}}' }, center: true },
      { kind: 'para', text: { ar: '{{company.phone}} — {{company.email}}', en: '{{company.phone}} | {{company.email}}' }, center: true },
    ],
  },
];

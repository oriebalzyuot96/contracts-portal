import { ClauseTemplate } from '../../engine/building-blocks';

/**
 * Generic contract clauses for the ready-made content gallery, each in Arabic and English. They are
 * neutral templates for legal review, not advice. `{{key}}` becomes a placeholder on insert; the keys
 * match the editor's business placeholders, so they fill from the same values.
 */
export const GALLERY_CLAUSES: readonly ClauseTemplate[] = [
  {
    id: 'definitions',
    ar: {
      title: 'التعريفات',
      body: [
        'يكون للكلمات والعبارات الآتية أينما وردت في هذا العقد المعاني الموضحة أمام كلٍّ منها، ما لم يقتضِ السياق خلاف ذلك:',
        '«العقد»: هذا العقد بما في ذلك تمهيده وملاحقه وأي تعديل يُجرى عليه وفقًا لأحكامه.',
        '«الطرف الأول»: {{first_party.name}}.',
        '«الطرف الثاني»: {{second_party.name}}.',
        '«الطرفان»: الطرف الأول والطرف الثاني مجتمعَين، ويُقصد بـ«الطرف» أيٌّ منهما.',
        '«تاريخ السريان»: {{contract.start_date}}.',
        '«يوم العمل»: أي يوم عدا يومي الجمعة والسبت والعطلات الرسمية في المملكة العربية السعودية.',
      ],
    },
    en: {
      title: 'Definitions',
      body: [
        'In this Agreement, the following words and expressions shall have the meanings set out below, unless the context requires otherwise:',
        '"Agreement": this agreement, including its preamble, annexes and any amendment made to it in accordance with its terms.',
        '"First Party": {{first_party.name}}.',
        '"Second Party": {{second_party.name}}.',
        '"Parties": the First Party and the Second Party together, and "Party" means either of them.',
        '"Effective Date": {{contract.start_date}}.',
        '"Business Day":' +
          ' any day other than a Friday, a Saturday or an official public holiday in the Kingdom of Saudi Arabia.',
      ],
    },
  },
  {
    id: 'subject',
    ar: {
      title: 'موضوع العقد',
      body: [
        'يلتزم الطرف الثاني بأن يقدّم للطرف الأول الخدمات و/أو الأعمال الموضحة في ملحق هذا العقد (ويُشار إليها بـ«الخدمات»)، وفقًا لأحكام هذا العقد وشروطه والمواصفات المتفق عليها بين الطرفين.',
        'يُعدّ تمهيد هذا العقد وملاحقه جزءًا لا يتجزأ منه، ويُقرأ ويُفسَّر معه، وفي حال التعارض تسود أحكام صلب العقد.',
      ],
    },
    en: {
      title: 'Subject of the Agreement',
      body: [
        'The Second Party undertakes to provide the First Party with the services and/or works described in the annex to this Agreement (the "Services"), in accordance with the terms and conditions of this Agreement and the specifications agreed between the Parties.',
        'The preamble and annexes of this Agreement form an integral part of it and shall be read and interpreted together with it. In the event of any conflict, the provisions of the main body of this Agreement shall prevail.',
      ],
    },
  },
  {
    id: 'term',
    ar: {
      title: 'مدة العقد وتجديده',
      body: [
        'يسري هذا العقد اعتبارًا من {{contract.start_date}} ويستمر حتى {{contract.end_date}}، ما لم يُنهَ قبل ذلك وفقًا لأحكامه.',
        'يتجدد هذا العقد لمدة مماثلة أو لأي مدة أخرى يتفق عليها الطرفان كتابةً، ما لم يُخطر أحد الطرفين الآخرَ كتابةً برغبته في عدم التجديد قبل انتهاء المدة السارية بثلاثين (30) يومًا على الأقل.',
      ],
    },
    en: {
      title: 'Term and Renewal',
      body: [
        'This Agreement shall enter into force on {{contract.start_date}} and shall remain in force until {{contract.end_date}}, unless terminated earlier in accordance with its provisions.',
        'This Agreement shall be renewed for a similar period, or for any other period agreed by the Parties in writing, unless either Party notifies the other in writing of its wish not to renew at least thirty (30) days before the end of the current term.',
      ],
    },
  },
  {
    id: 'payment',
    ar: {
      title: 'المقابل المالي وشروط الدفع',
      body: [
        'مقابل قيام الطرف الثاني بتنفيذ التزاماته بموجب هذا العقد، يدفع له الطرف الأول مبلغًا إجماليًا قدره {{contract.value}} ريال سعودي، شاملًا ضريبة القيمة المضافة ما لم يُنص على خلاف ذلك.',
        'يتم السداد خلال ثلاثين (30) يومًا من تاريخ استلام الطرف الأول فاتورة ضريبية صحيحة، وذلك بالتحويل البنكي إلى الحساب الذي يحدده الطرف الثاني كتابةً.',
        'يحق للطرف الأول حجب سداد أي مبلغ يكون محل اعتراض بحسن نية، على أن يُخطر الطرف الثاني كتابةً بأسباب الاعتراض خلال مدة السداد، ويسعى الطرفان إلى تسوية الخلاف وديًا.',
      ],
    },
    en: {
      title: 'Consideration and Payment Terms',
      body: [
        'In consideration of the Second Party performing its obligations under this Agreement, the First Party shall pay the Second Party a total amount of {{contract.value}} Saudi riyals, inclusive of value added tax unless stated otherwise.',
        'Payment shall be made within thirty (30) days from the date the First Party receives a correct tax invoice, by bank transfer to the account designated by the Second Party in writing.',
        'The First Party may withhold payment of any amount disputed in good faith, provided that it notifies the Second Party in writing of the reasons for the dispute within the payment period, and the Parties shall seek to settle the dispute amicably.',
      ],
    },
  },
  {
    id: 'confidentiality',
    ar: {
      title: 'السرية',
      body: [
        'يلتزم كل طرف بالمحافظة على سرية جميع المعلومات والمستندات التي يفصح عنها الطرف الآخر له فيما يتعلق بهذا العقد، وعدم الإفصاح عنها لأي طرف ثالث أو استخدامها لأي غرض غير تنفيذ هذا العقد دون موافقة كتابية مسبقة من الطرف المفصح.',
        'لا يسري هذا الالتزام على المعلومات المتاحة للعموم أو التي تصبح كذلك دون تقصير من الطرف المتلقي، أو التي يلزم الإفصاح عنها بموجب الأنظمة أو بأمر من جهة مختصة، على أن يُخطَر الطرف الآخر فورًا متى سمحت الأنظمة بذلك.',
        'تظل الالتزامات الواردة في هذا البند سارية لمدة ثلاث (3) سنوات بعد انتهاء هذا العقد أو إنهائه.',
      ],
    },
    en: {
      title: 'Confidentiality',
      body: [
        'Each Party shall keep confidential all information and documents disclosed to it by the other Party in connection with this Agreement, and shall not disclose them to any third party or use them for any purpose other than the performance of this Agreement without the prior written consent of the disclosing Party.',
        'This obligation shall not apply to information that is or becomes publicly available through no fault of the receiving Party, or that must be disclosed by law or by order of a competent authority, provided that the other Party is notified promptly where the law permits.',
        'The obligations under this clause shall survive the expiry or termination of this Agreement for a period of three (3) years.',
      ],
    },
  },
  {
    id: 'termination',
    ar: {
      title: 'إنهاء العقد',
      body: [
        'يحق لأي من الطرفين إنهاء هذا العقد بموجب إشعار كتابي يُوجَّه إلى الطرف الآخر إذا أخلّ الطرف الآخر إخلالًا جوهريًا بأي من التزاماته ولم يعالج ذلك الإخلال خلال ثلاثين (30) يومًا من تاريخ استلامه إشعارًا كتابيًا يحدد الإخلال.',
        'يحق لأي من الطرفين إنهاء هذا العقد فورًا بموجب إشعار كتابي إذا أُعسر الطرف الآخر أو أُشهر إفلاسه أو دخل في إجراءات التصفية.',
        'لا يؤثر إنهاء هذا العقد على حقوق الطرفين والتزاماتهما المستحقة قبل تاريخ الإنهاء.',
      ],
    },
    en: {
      title: 'Termination',
      body: [
        'Either Party may terminate this Agreement by written notice to the other Party if the other Party commits a material breach of any of its obligations and fails to remedy that breach within thirty (30) days of receiving a written notice specifying the breach.',
        'Either Party may terminate this Agreement with immediate effect by written notice if the other Party becomes insolvent, is declared bankrupt or enters into liquidation.',
        'Termination of this Agreement shall not affect the rights and obligations of the Parties accrued before the date of termination.',
      ],
    },
  },
  {
    id: 'force-majeure',
    ar: {
      title: 'القوة القاهرة',
      body: [
        'لا يُسأل أي من الطرفين عن أي تأخير أو إخفاق في تنفيذ التزاماته بموجب هذا العقد متى كان ذلك ناتجًا عن قوة قاهرة خارجة عن سيطرته المعقولة ولم يكن بالإمكان توقعها أو تفاديها، كالكوارث الطبيعية والأوبئة والحروب وقرارات الجهات الحكومية.',
        'يلتزم الطرف المتأثر بإخطار الطرف الآخر كتابةً خلال سبعة (7) أيام من وقوع القوة القاهرة، مع بيان طبيعتها ومدتها المتوقعة، واتخاذ جميع التدابير المعقولة للحد من آثارها.',
        'إذا استمرت القوة القاهرة مدة تزيد على تسعين (90) يومًا متتالية، جاز لأي من الطرفين إنهاء هذا العقد بإشعار كتابي إلى الطرف الآخر دون أن يترتب على ذلك أي تعويض.',
      ],
    },
    en: {
      title: 'Force Majeure',
      body: [
        'Neither Party shall be liable for any delay or failure in performing its obligations under this Agreement to the extent caused by a force majeure event beyond its reasonable control that could not have been foreseen or avoided, such as natural disasters, epidemics, war or decisions of public authorities.',
        'The affected Party shall notify the other Party in writing within seven (7) days of the occurrence of the force majeure event, stating its nature and expected duration, and shall take all reasonable measures to mitigate its effects.',
        'If the force majeure event continues for more than ninety (90) consecutive days, either Party may terminate this Agreement by written notice to the other Party without liability for compensation.',
      ],
    },
  },
  {
    id: 'law-courts',
    ar: {
      title: 'النظام الواجب التطبيق وتسوية النزاعات (المحاكم)',
      body: [
        'يخضع هذا العقد ويُفسَّر وفقًا للأنظمة المعمول بها في المملكة العربية السعودية.',
        'يسعى الطرفان إلى تسوية أي نزاع ينشأ عن هذا العقد أو يتعلق به وديًا، فإن لم تتم تسويته خلال ثلاثين (30) يومًا من تاريخ إخطار أحد الطرفين الآخرَ به، يُحال النزاع إلى المحاكم المختصة في مدينة {{contract.city}} بالمملكة العربية السعودية.',
      ],
    },
    en: {
      title: 'Governing Law and Dispute Resolution (Courts)',
      body: [
        'This Agreement shall be governed by and construed in accordance with the laws and regulations in force in the Kingdom of Saudi Arabia.',
        'The Parties shall seek to settle amicably any dispute arising out of or in connection with this Agreement. If the dispute is not settled within thirty (30) days of either Party notifying the other of it, the dispute shall be referred to the competent courts in the city of {{contract.city}}, Kingdom of Saudi Arabia.',
      ],
    },
  },
  {
    id: 'law-arbitration',
    ar: {
      title: 'النظام الواجب التطبيق وتسوية النزاعات (التحكيم)',
      body: [
        'يخضع هذا العقد ويُفسَّر وفقًا للأنظمة المعمول بها في المملكة العربية السعودية.',
        'يسعى الطرفان إلى تسوية أي نزاع ينشأ عن هذا العقد أو يتعلق به وديًا، فإن لم تتم تسويته خلال ثلاثين (30) يومًا من تاريخ إخطار أحد الطرفين الآخرَ به، يُسوّى النزاع نهائيًا عن طريق التحكيم وفقًا لنظام التحكيم في المملكة العربية السعودية وقواعد المركز السعودي للتحكيم التجاري السارية وقت تقديم طلب التحكيم.',
        'يكون مقر التحكيم مدينة {{contract.city}}، ولغته العربية، وتُشكَّل هيئة التحكيم من محكّم فرد ما لم يتفق الطرفان على خلاف ذلك، ويكون حكمها نهائيًا وملزمًا للطرفين.',
      ],
    },
    en: {
      title: 'Governing Law and Dispute Resolution (Arbitration)',
      body: [
        'This Agreement shall be governed by and construed in accordance with the laws and regulations in force in the Kingdom of Saudi Arabia.',
        'The Parties shall seek to settle amicably any dispute arising out of or in connection with this Agreement. If the dispute is not settled within thirty (30) days of either Party notifying the other of it, the dispute shall be finally resolved by arbitration under the Arbitration Law of the Kingdom of Saudi Arabia and the rules of the Saudi Center for Commercial Arbitration in force when the request for arbitration is filed.',
        'The seat of arbitration shall be the city of {{contract.city}}, the language of arbitration shall be Arabic, and the tribunal shall consist of a sole arbitrator unless the Parties agree otherwise. The award shall be final and binding on the Parties.',
      ],
    },
  },
  {
    id: 'notices',
    ar: {
      title: 'الإشعارات',
      body: [
        'تكون جميع الإشعارات والمراسلات بموجب هذا العقد كتابيةً، وتُسلَّم باليد أو بالبريد المسجل أو بالبريد الإلكتروني على العناوين الموضحة أدناه، أو أي عنوان آخر يُخطر به أحد الطرفين الآخرَ كتابةً:',
        'الطرف الأول: {{first_party.address}} — البريد الإلكتروني: {{first_party.email}}',
        'الطرف الثاني: {{second_party.address}} — البريد الإلكتروني: {{second_party.email}}',
        'يُعدّ الإشعار مستلمًا في تاريخ تسليمه إذا سُلّم باليد، وفي تاريخ إرساله إذا أُرسل بالبريد الإلكتروني خلال ساعات العمل، ووفق ما يثبته سجل التسليم إذا أُرسل بالبريد المسجل.',
      ],
    },
    en: {
      title: 'Notices',
      body: [
        'All notices and communications under this Agreement shall be in writing and delivered by hand, by registered mail or by email to the addresses set out below, or to any other address that a Party notifies to the other in writing:',
        'First Party: {{first_party.address}}, email: {{first_party.email}}',
        'Second Party: {{second_party.address}}, email: {{second_party.email}}',
        'A notice shall be deemed received on the date of delivery if delivered by hand, on the date of sending if sent by email during business hours, or as shown by the delivery record if sent by registered mail.',
      ],
    },
  },
  {
    id: 'amendments',
    ar: {
      title: 'تعديل العقد',
      body: [
        'لا يُعتدّ بأي تعديل على هذا العقد ما لم يكن مكتوبًا وموقعًا من الممثلين المفوضين نظامًا عن الطرفين.',
      ],
    },
    en: {
      title: 'Amendments',
      body: [
        'No amendment to this Agreement shall be valid unless it is made in writing and signed by the duly authorised representatives of both Parties.',
      ],
    },
  },
  {
    id: 'entire-agreement',
    ar: {
      title: 'كامل الاتفاق',
      body: [
        'يمثل هذا العقد بملاحقه كامل الاتفاق بين الطرفين بشأن موضوعه، ويحل محل جميع المفاوضات والتفاهمات والاتفاقات السابقة، المكتوبة منها والشفهية، المتعلقة به.',
      ],
    },
    en: {
      title: 'Entire Agreement',
      body: [
        'This Agreement, together with its annexes, constitutes the entire agreement between the Parties with respect to its subject matter and supersedes all prior negotiations, understandings and agreements, whether written or oral, relating to it.',
      ],
    },
  },
  {
    id: 'severability',
    ar: {
      title: 'استقلالية البنود',
      body: [
        'إذا تبيّن بطلان أي حكم من أحكام هذا العقد أو تعذّر تنفيذه، فلا يؤثر ذلك على صحة بقية أحكامه، ويستبدل الطرفان بالحكم الباطل حكمًا صحيحًا يحقق قدر الإمكان الغرض المقصود منه.',
      ],
    },
    en: {
      title: 'Severability',
      body: [
        'If any provision of this Agreement is found to be invalid or unenforceable, this shall not affect the validity of its remaining provisions, and the Parties shall replace the invalid provision with a valid one that achieves its intended purpose as closely as possible.',
      ],
    },
  },
  {
    id: 'counterparts',
    ar: {
      title: 'نسخ العقد',
      body: [
        'حُرِّر هذا العقد بتاريخ {{contract.date}} من نسختين (2) أصليتين متساويتين في الحجية النظامية، وتسلّم كل طرف نسخة منه للعمل بموجبها. ويجوز توقيع هذا العقد إلكترونيًا، ويكون للتوقيع الإلكتروني الأثر ذاته للتوقيع الخطي.',
      ],
    },
    en: {
      title: 'Counterparts',
      body: [
        'This Agreement has been executed on {{contract.date}} in two (2) original counterparts of equal legal force, and each Party has received one counterpart to act upon. This Agreement may be signed electronically, and an electronic signature shall have the same effect as a handwritten signature.',
      ],
    },
  },
];

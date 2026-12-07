import type { SignatureSector } from '../types/signature-templates-signature-sector.types';
import type { SectorInfo } from '../models/signature-templates-sector-info.model';
import type { SignatureStyle } from '../types/signature-templates-signature-style.types';
import type { SignatureTemplate } from '../models/signature-templates-signature-template.model';

export const SECTORS: Record<SignatureSector, SectorInfo> = {
  general: {
    icon: 'description',
    accent: '#37474f',
    title: { ar: 'صفحة التواقيع', en: 'Signatures' },
    subtitle: { ar: 'اعتماد الأطراف لما ورد في هذه الوثيقة', en: 'The parties approve this document' },
    roles: [{ ar: 'الطرف الأول', en: 'First party' }, { ar: 'الطرف الثاني', en: 'Second party' }, { ar: 'الطرف الثالث', en: 'Third party' }],
    extra: { ar: 'رقم الهوية', en: 'ID number' },
    note: { ar: 'وقّع الأطراف على هذه الوثيقة بعد الاطلاع على جميع بنودها والموافقة عليها.', en: 'The parties sign after reading and agreeing to every term of this document.' },
  },
  bank: {
    icon: 'account_balance',
    accent: '#0b4f6c',
    title: { ar: 'نموذج اعتماد التواقيع المصرفية', en: 'Bank signature authorisation' },
    subtitle: { ar: 'يُعتمد هذا النموذج لدى الفرع وفق سياسات البنك', en: 'Kept at the branch under the bank’s policies' },
    roles: [{ ar: 'صاحب الحساب', en: 'Account holder' }, { ar: 'مدير الفرع', en: 'Branch manager' }, { ar: 'موظف خدمة العملاء', en: 'Customer service officer' }],
    extra: { ar: 'رقم الحساب', en: 'Account number' },
    note: { ar: 'أقر بصحة البيانات أعلاه وأفوض البنك باعتماد توقيعي في جميع التعاملات.', en: 'I confirm the details above and authorise the bank to rely on my signature.' },
  },
  school: {
    icon: 'school',
    accent: '#2e7d32',
    title: { ar: 'إقرار وتوقيع ولي الأمر', en: 'Parent and school acknowledgement' },
    subtitle: { ar: 'العام الدراسي — إدارة المدرسة', en: 'School year — school administration' },
    roles: [{ ar: 'ولي الأمر', en: 'Parent / guardian' }, { ar: 'مدير المدرسة', en: 'Principal' }, { ar: 'المرشد الطلابي', en: 'Student counsellor' }],
    extra: { ar: 'رقم الطالب', en: 'Student number' },
    note: { ar: 'أقر بالاطلاع على لوائح المدرسة والالتزام بها ومتابعة ابني/ابنتي.', en: 'I have read the school rules and agree to follow them with my child.' },
  },
  hospital: {
    icon: 'local_hospital',
    accent: '#00838f',
    title: { ar: 'إقرار وموافقة طبية', en: 'Medical consent' },
    subtitle: { ar: 'يُحفظ في الملف الطبي للمريض', en: 'Kept in the patient’s medical record' },
    roles: [{ ar: 'المريض أو من ينوب عنه', en: 'Patient or representative' }, { ar: 'الطبيب المعالج', en: 'Attending physician' }, { ar: 'الممرض المسؤول', en: 'Nurse in charge' }],
    extra: { ar: 'رقم الملف الطبي', en: 'Medical record number' },
    note: { ar: 'أقر بأنه تم شرح الإجراء والمخاطر المحتملة وأوافق عليه بكامل إرادتي.', en: 'The procedure and its risks were explained to me and I consent freely.' },
  },
  realEstate: {
    icon: 'apartment',
    accent: '#6d4c41',
    title: { ar: 'توقيع عقد الإيجار', en: 'Lease signatures' },
    subtitle: { ar: 'العقار وفق الصك والبيانات الموضحة', en: 'For the property in the deed above' },
    roles: [{ ar: 'المؤجر', en: 'Landlord' }, { ar: 'المستأجر', en: 'Tenant' }, { ar: 'الوسيط العقاري', en: 'Real estate broker' }],
    extra: { ar: 'رقم الصك', en: 'Title deed number' },
    note: { ar: 'اتفق الطرفان على شروط الإيجار والتزما بتسليم العقار بحالته.', en: 'Both parties agree to the lease and to the property’s condition at hand-over.' },
  },
  employment: {
    icon: 'badge',
    accent: '#3949ab',
    title: { ar: 'توقيع عقد العمل', en: 'Employment contract signatures' },
    subtitle: { ar: 'وفق نظام العمل ولوائح المنشأة', en: 'Under the labour law and company policy' },
    roles: [{ ar: 'الموظف', en: 'Employee' }, { ar: 'مدير الموارد البشرية', en: 'HR manager' }, { ar: 'المدير المباشر', en: 'Line manager' }],
    extra: { ar: 'الرقم الوظيفي', en: 'Employee number' },
    note: { ar: 'يقر الطرفان بالموافقة على الراتب والمزايا وساعات العمل الواردة في العقد.', en: 'Both parties agree to the salary, benefits and hours in this contract.' },
  },
  government: {
    icon: 'gavel',
    accent: '#006c35',
    title: { ar: 'اعتماد رسمي', en: 'Official approval' },
    subtitle: { ar: 'جهة حكومية — إدارة الشؤون الإدارية', en: 'Government entity — administration' },
    roles: [{ ar: 'مقدم الطلب', en: 'Applicant' }, { ar: 'الموظف المختص', en: 'Responsible officer' }, { ar: 'صاحب الصلاحية', en: 'Approving authority' }],
    extra: { ar: 'رقم الهوية الوطنية', en: 'National ID' },
    note: { ar: 'تم التحقق من البيانات واعتمادها وفق الأنظمة والتعليمات المعمول بها.', en: 'The details were verified and approved under the applicable rules.' },
  },
  legal: {
    icon: 'balance',
    accent: '#4a148c',
    title: { ar: 'توقيع الأطراف والشهود', en: 'Signatures of parties and witnesses' },
    subtitle: { ar: 'مكتب المحاماة والاستشارات القانونية', en: 'Law and legal advisory office' },
    roles: [{ ar: 'الموكِّل', en: 'Client' }, { ar: 'المحامي الوكيل', en: 'Attorney' }, { ar: 'الشاهد', en: 'Witness' }],
    extra: { ar: 'رقم الوكالة', en: 'Power of attorney number' },
    note: { ar: 'حُرر هذا المستند من نسختين أصليتين بيد كل طرف نسخة للعمل بموجبها.', en: 'Made in two originals, one for each party, to act upon.' },
  },
  construction: {
    icon: 'engineering',
    accent: '#e65100',
    title: { ar: 'محضر استلام وتوقيع', en: 'Hand-over and sign-off' },
    subtitle: { ar: 'المشروع وفق نطاق العمل والمخططات المعتمدة', en: 'Project per the approved scope and drawings' },
    roles: [{ ar: 'المالك', en: 'Owner' }, { ar: 'المقاول', en: 'Contractor' }, { ar: 'الاستشاري المشرف', en: 'Supervising consultant' }],
    extra: { ar: 'رقم المشروع', en: 'Project number' },
    note: { ar: 'تم الاستلام بعد المعاينة ومطابقة الأعمال للمواصفات والملاحظات المرفقة.', en: 'Received after inspection against the specifications and attached notes.' },
  },
  charity: {
    icon: 'volunteer_activism',
    accent: '#ad1457',
    title: { ar: 'اتفاقية شراكة مجتمعية', en: 'Community partnership agreement' },
    subtitle: { ar: 'جمعية خيرية مرخصة', en: 'Licensed charitable association' },
    roles: [{ ar: 'ممثل الجمعية', en: 'Association representative' }, { ar: 'الشريك الداعم', en: 'Supporting partner' }, { ar: 'منسق البرنامج', en: 'Programme coordinator' }],
    extra: { ar: 'رقم الترخيص', en: 'Licence number' },
    note: { ar: 'يلتزم الطرفان بتنفيذ البرنامج بما يحقق الأثر المجتمعي المتفق عليه.', en: 'Both parties will run the programme for the agreed community impact.' },
  },
};

export const SECTOR_ORDER: readonly SignatureSector[] = [
  'general', 'bank', 'school', 'hospital', 'realEstate', 'employment', 'government', 'legal', 'construction', 'charity',
];

export const STYLE_ORDER: readonly SignatureStyle[] = [
  'classic', 'band', 'sidebar', 'certificate', 'cards', 'ledger', 'minimal', 'seal', 'letterhead', 'witness',
];

/** Every design: each sector in each style, 100 in all. */
export const SIGNATURE_TEMPLATES: readonly SignatureTemplate[] = SECTOR_ORDER.flatMap(sector =>
  STYLE_ORDER.map(style => ({ id: `${sector}.${style}`, sector, style }))
);

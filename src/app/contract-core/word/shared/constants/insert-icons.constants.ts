import { BilingualText } from '../../engine/building-blocks';

export interface InsertIcon {
  /** File name under the icons folder, without `.svg`. */
  file: string;
  name: BilingualText;
}

export const INSERT_ICONS_FOLDER = '/assets/images/icons/';

/** The Insert > Icons library: app icons that read well on a contract page. */
export const INSERT_ICONS: readonly InsertIcon[] = [
  { file: 'contract', name: { ar: 'عقد', en: 'Contract' } },
  { file: 'contracts', name: { ar: 'عقود', en: 'Contracts' } },
  { file: 'description', name: { ar: 'مستند', en: 'Document' } },
  { file: 'article', name: { ar: 'مقال', en: 'Article' } },
  { file: 'note', name: { ar: 'ملاحظة', en: 'Note' } },
  { file: 'notes', name: { ar: 'ملاحظات', en: 'Notes' } },
  { file: 'file_copy', name: { ar: 'نسخة', en: 'Copy' } },
  { file: 'receipt', name: { ar: 'إيصال', en: 'Receipt' } },
  { file: 'receipt_long', name: { ar: 'فاتورة', en: 'Invoice' } },
  { file: 'promissory-note', name: { ar: 'سند لأمر', en: 'Promissory note' } },
  { file: 'signature', name: { ar: 'توقيع', en: 'Signature' } },
  { file: 'stamp', name: { ar: 'ختم', en: 'Stamp' } },
  { file: 'approval', name: { ar: 'اعتماد', en: 'Approval' } },
  { file: 'verify', name: { ar: 'تحقق', en: 'Verified' } },
  { file: 'check-circle', name: { ar: 'تم', en: 'Done' } },
  { file: 'done_all', name: { ar: 'مكتمل', en: 'Complete' } },
  { file: 'person', name: { ar: 'شخص', en: 'Person' } },
  { file: 'group', name: { ar: 'مجموعة', en: 'Group' } },
  { file: 'badge', name: { ar: 'بطاقة', en: 'Badge' } },
  { file: 'company', name: { ar: 'شركة', en: 'Company' } },
  { file: 'apartment', name: { ar: 'مبنى', en: 'Building' } },
  { file: 'home', name: { ar: 'منزل', en: 'Home' } },
  { file: 'hierarchy', name: { ar: 'هيكل', en: 'Hierarchy' } },
  { file: 'calendar_month', name: { ar: 'تقويم', en: 'Calendar' } },
  { file: 'schedule', name: { ar: 'وقت', en: 'Time' } },
  { file: 'mail', name: { ar: 'بريد', en: 'Mail' } },
  { file: 'smartphone', name: { ar: 'هاتف', en: 'Phone' } },
  { file: 'chat_bubble', name: { ar: 'محادثة', en: 'Chat' } },
  { file: 'send-outline', name: { ar: 'إرسال', en: 'Send' } },
  { file: 'link-icon', name: { ar: 'رابط', en: 'Link' } },
  { file: 'lock-outline', name: { ar: 'قفل', en: 'Lock' } },
  { file: 'vpn_key', name: { ar: 'مفتاح', en: 'Key' } },
  { file: 'flag', name: { ar: 'علم', en: 'Flag' } },
  { file: 'info', name: { ar: 'معلومة', en: 'Information' } },
  { file: 'alert-triangle', name: { ar: 'تنبيه', en: 'Warning' } },
  { file: 'chart', name: { ar: 'مخطط', en: 'Chart' } },
  { file: 'search', name: { ar: 'بحث', en: 'Search' } },
  { file: 'download', name: { ar: 'تنزيل', en: 'Download' } },
  { file: 'settings-pdf', name: { ar: 'إعدادات', en: 'Settings' } },
  { file: 'visibility', name: { ar: 'عرض', en: 'View' } },
];

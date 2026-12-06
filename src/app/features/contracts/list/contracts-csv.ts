import { Contract } from '../../../core/data/data.types';
import { I18nService } from '../../../core/i18n/i18n.service';

const cell = (value: string): string => `"${value.replaceAll('"', '""')}"`;

export function buildCsv(rows: readonly Contract[], i18n: I18nService, creator: (id: string) => string): string {
  const head = [
    i18n.t('csv.reference'),
    i18n.t('csv.name'),
    i18n.t('csv.type'),
    i18n.t('csv.status'),
    i18n.t('csv.creator'),
    i18n.t('csv.created'),
    i18n.t('csv.expiry'),
    i18n.t('csv.recipients'),
  ];
  const lines = rows.map(c =>
    [
      c.reference,
      c.fileName,
      i18n.t(`type.${c.type}`),
      i18n.t(`status.${c.status}`),
      creator(c.creatorId),
      c.createdAt.slice(0, 10),
      c.expiryDate,
      c.recipients.map(r => r.name).join(' | '),
    ]
      .map(cell)
      .join(','),
  );
  return [head.map(cell).join(','), ...lines].join('\r\n');
}

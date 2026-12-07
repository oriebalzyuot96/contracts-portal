import { inject, Pipe, PipeTransform } from '@angular/core';
import { RevisionType } from '../../engine/revisions';
import { TranslationKey } from '../../core/i18n/translation-key';
import { I18nService } from '../../core/services/i18n/i18n.service';

const LABELS: Record<RevisionType, TranslationKey> = {
  insert: 'WORD_EDITOR_REV_INSERT',
  delete: 'WORD_EDITOR_REV_DELETE',
  format: 'WORD_EDITOR_REV_FORMAT',
  'paragraph-insert': 'WORD_EDITOR_REV_PARAGRAPH_INSERT',
  'paragraph-delete': 'WORD_EDITOR_REV_PARAGRAPH_DELETE',
  'row-insert': 'WORD_EDITOR_REV_ROW_INSERT',
  'row-delete': 'WORD_EDITOR_REV_ROW_DELETE',
};

export function revisionLabelKey(type: RevisionType): TranslationKey {
  return LABELS[type];
}

/** `{{ revision.type | revisionLabel }}`: the translated name of a tracked-change kind. */
@Pipe({ name: 'revisionLabel' })
export class RevisionLabelPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(type: RevisionType): string {
    return this.i18n.t(LABELS[type]);
  }
}

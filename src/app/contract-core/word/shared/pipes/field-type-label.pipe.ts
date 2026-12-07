import { inject, Pipe, PipeTransform } from '@angular/core';
import { FieldType } from '../../engine/fields';
import { I18nService } from '../../core/services/i18n/i18n.service';
import { FIELD_TYPE_LABEL } from '../constants/field-ui.constants';

/** `{{ f.type | fieldType }}`: the translated name of a field type. */
@Pipe({ name: 'fieldType' })
export class FieldTypeLabelPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(type: FieldType): string {
    return this.i18n.t(FIELD_TYPE_LABEL[type]);
  }
}

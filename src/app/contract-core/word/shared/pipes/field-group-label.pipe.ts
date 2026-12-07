import { inject, Pipe, PipeTransform } from '@angular/core';
import { FieldGroup } from '../../engine/fields';
import { I18nService } from '../../core/services/i18n/i18n.service';
import { FIELD_GROUP_LABEL } from '../constants/field-ui.constants';

/** `{{ group | fieldGroup }}`: the translated name of a palette section. */
@Pipe({ name: 'fieldGroup' })
export class FieldGroupLabelPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(group: FieldGroup): string {
    return this.i18n.t(FIELD_GROUP_LABEL[group]);
  }
}

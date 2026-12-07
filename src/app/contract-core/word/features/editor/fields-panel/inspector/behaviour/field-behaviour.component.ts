import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../../../shared/ui/button/button.component';
import { Section } from '../../../../../shared/ui/section/section.component';
import { Switch } from '../../../../../shared/ui/switch/switch.component';
import { SignatureField } from '../../../../../engine/fields';
import { FIELD_INSPECTOR } from '../field-inspector.token';

/** The inspector's Behaviour section: force apply (with its confirmation) and the position and size locks. */
@Component({
  selector: 'dc-wce-field-behaviour',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Button, Section, Switch],
  templateUrl: './field-behaviour.component.html',
  styleUrls: ['../field-inspector.component.scss', './field-behaviour.component.scss'],
})
export class FieldBehaviour {
  readonly f = input.required<SignatureField>();
  protected readonly host = inject(FIELD_INSPECTOR);
}

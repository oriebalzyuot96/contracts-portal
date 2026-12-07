import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ContractToolsService } from '../../../core/services/contract-tools/contract-tools.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ClauseRule, RULE_OPS, RuleOp, validRule } from '../../../engine/conditions';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { RULE_OP_LABELS } from '../../../shared/constants/variable-labels.constants';

/**
 * The rule of a conditional clause: a variable, a comparison and a value. The clause is kept in the
 * .docx as a content control; the server applies the rule when contracts are generated.
 */
@Component({
  selector: 'dc-wce-condition-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, TextField, TranslatePipe],
  templateUrl: './condition-dialog.component.html',
  styleUrls: ['../insert-dialogs/insert-dialogs.scss', './contract-dialogs.scss'],
})
export class ConditionDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  protected readonly tools = inject(ContractToolsService);
  private readonly i18n = inject(I18nService);

  private readonly current = this.tools.currentRule();
  protected readonly editing = !!this.current;
  protected readonly variable = signal(
    this.current?.variable ?? this.session.template().values[0]?.key ?? ''
  );
  protected readonly op = signal<RuleOp>(this.current?.op ?? RuleOp.Eq);
  protected readonly value = signal(this.current?.value ?? '');

  protected readonly variableOptions: DropdownOption[] = this.session
    .template()
    .values.map(v => ({ value: v.key, label: v.key, testId: 'condition-var-' + v.key }));
  protected readonly opOptions: DropdownOption<RuleOp>[] = RULE_OPS.map(op => ({
    value: op,
    label: this.i18n.t(RULE_OP_LABELS[op]),
    testId: 'condition-op-' + op,
  }));
  protected readonly rule = computed<ClauseRule>(() => ({
    variable: this.variable().trim(),
    op: this.op(),
    value: this.op() === RuleOp.Empty ? '' : this.value(),
  }));
  protected readonly valid = computed(() => validRule(this.rule()));
  protected readonly preview = computed(() =>
    this.valid() ? this.tools.ruleText(this.rule()) : ''
  );

  protected apply() {
    if (this.valid() && this.tools.applyRule(this.rule())) this.closed.emit();
  }

  protected remove() {
    this.tools.removeCondition();
    this.closed.emit();
  }
}

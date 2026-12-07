import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { ProtectionKind } from '../../../engine/protection';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { FeedbackService } from '../../../core/services/feedback/feedback.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ProtectionService } from '../../../core/services/protection/protection.service';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { PROTECTION_KINDS, PROTECTION_LABELS } from '../constants/editor.constants';

/** The group Word calls Everyone (w:edGrp="everyone"). */
const EVERYONE = 'everyone';

/**
 * Restrict editing, like Word's pane: pick the restriction, mark the selection editable for
 * everyone or named people, set an optional password and start enforcing; or stop it.
 */
@Component({
  selector: 'dc-wce-protect-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, Dropdown, TextField, TranslatePipe],
  templateUrl: './protect-dialog.component.html',
  styleUrl: './protect-dialog.component.scss',
})
export class ProtectDialog {
  protected readonly protection = inject(ProtectionService);
  protected readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  readonly closed = output<void>();

  protected readonly kinds: DropdownOption<ProtectionKind>[] = PROTECTION_KINDS.map(k => ({
    value: k,
    label: this.i18n.t(PROTECTION_LABELS[k]),
    testId: 'kind-' + k,
  }));
  protected readonly kind = signal<ProtectionKind>(
    this.protection.kind() === ProtectionKind.None
      ? ProtectionKind.ReadOnly
      : this.protection.kind()
  );
  protected readonly withRanges = computed(
    () => this.kind() === ProtectionKind.ReadOnly || this.kind() === ProtectionKind.Comments
  );
  protected readonly kindLabel = computed(() => PROTECTION_LABELS[this.protection.kind()]);
  /** Who the next exception is for: 'everyone' and person names. */
  protected readonly chosen = signal<ReadonlySet<string>>(new Set([EVERYONE]));
  protected readonly ranges = signal(this.protection.allRanges().length);
  protected readonly password = signal('');
  protected readonly confirm = signal('');
  protected readonly mismatch = signal(false);
  protected readonly wrong = signal(false);
  protected readonly busy = signal(false);
  protected readonly everyone = EVERYONE;

  protected toggle(who: string, on: boolean) {
    this.chosen.update(s => {
      const next = new Set(s);
      if (on) next.add(who);
      else next.delete(who);
      return next;
    });
  }

  protected addException() {
    const who = [...this.chosen()].map(w => (w === EVERYONE ? { group: EVERYONE } : { editor: w }));
    if (this.protection.addException(who)) this.feedback.info('WORD_EDITOR_MSG_EXCEPTION_ADDED');
    this.ranges.set(this.protection.allRanges().length);
  }

  protected removeExceptions() {
    const n = this.protection.removeExceptions();
    this.feedback.info(
      n ? 'WORD_EDITOR_MSG_EXCEPTIONS_REMOVED' : 'WORD_EDITOR_MSG_NO_EXCEPTION_HERE'
    );
    this.ranges.set(this.protection.allRanges().length);
  }

  protected async start() {
    if (this.password() !== this.confirm()) {
      this.mismatch.set(true);
      return;
    }
    this.busy.set(true);
    try {
      await this.protection.start(this.kind(), this.password());
      this.closed.emit();
    } finally {
      this.busy.set(false);
    }
  }

  protected async stop() {
    this.busy.set(true);
    try {
      const ok = await this.protection.stop(this.password());
      this.wrong.set(!ok);
      if (ok) this.closed.emit();
    } finally {
      this.busy.set(false);
    }
  }
}

import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { StepDirection } from '../../../core/enums/editor-action.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { FeedbackService } from '../../../core/services/feedback/feedback.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { SigningService } from '../../../core/services/signing/signing.service';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { ProgressRing } from '../../../shared/ui/progress-ring/progress-ring.component';

/** Floating bar while signing: progress ring, "x of y required fields", the signer, start, next and finish. */
@Component({
  selector: 'dc-wce-signing-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dropdown, IconButton, ProgressRing, TranslatePipe],
  templateUrl: './signing-bar.component.html',
  styleUrl: './signing-bar.component.scss',
  host: { role: 'toolbar', '[attr.aria-label]': 'label', '[class.wce-done]': 'complete()', 'data-testid': 'signing-bar' },
})
export class SigningBar {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  protected readonly signing = inject(SigningService);
  protected readonly Step = StepDirection;
  protected readonly started = signal(false);
  protected readonly label = inject(I18nService).t('WORD_EDITOR_MODE_SIGN_TITLE');

  protected readonly progress = computed(() => this.signing.progress());
  protected readonly complete = computed(() => this.progress().total > 0 && this.progress().done === this.progress().total);
  protected readonly ratio = computed(() => (this.progress().total ? this.progress().done / this.progress().total : 0));
  protected readonly signerChoices = computed<DropdownOption[]>(() => {
    this.session.fieldTick();
    return this.session.viewRef()?.store.signers.map((s) => ({ value: s.id, label: s.name })) ?? [];
  });
  protected readonly activeSigner = computed(() => {
    this.session.fieldTick();
    return this.session.viewRef()?.store.activeSigner ?? '';
  });

  constructor() {
    let wasComplete = this.complete();
    effect(() => {
      const complete = this.complete();
      if (complete && !wasComplete) this.feedback.info('WORD_EDITOR_ALL_DONE');
      wasComplete = complete;
    });
  }

  protected start() {
    this.started.set(true);
    this.signing.stepField(StepDirection.Forward);
  }

  protected next() {
    this.started.set(true);
    this.signing.stepField(StepDirection.Forward);
  }
}

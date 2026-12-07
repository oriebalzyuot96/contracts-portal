import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

/** A small bar over the pages offering to bring back something remembered, with a way to decline. */
@Component({
  selector: 'dc-pdf-recovery-prompt',
  imports: [TranslateModule],
  templateUrl: './pdf-recovery-prompt.component.html',
  styleUrl: './pdf-recovery-prompt.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfRecoveryPromptComponent {
  readonly message = input.required<string>();
  readonly params = input<Record<string, unknown>>({});
  readonly acceptLabel = input.required<string>();
  readonly declineLabel = input.required<string>();
  readonly note = input<string | null>(null);
  readonly accepted = output<void>();
  readonly declined = output<void>();
}

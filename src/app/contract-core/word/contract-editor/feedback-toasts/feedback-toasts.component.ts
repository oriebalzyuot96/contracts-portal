import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { FeedbackService } from '../../core/services/feedback/feedback.service';
import { Toast } from '../../shared/ui/toast/toast.component';

/** The error and the notice the editor shows over the page, from the feedback service. */
@Component({
  selector: 'dc-wce-feedback-toasts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Toast],
  templateUrl: './feedback-toasts.component.html',
})
export class FeedbackToasts {
  protected readonly feedback = inject(FeedbackService);
}

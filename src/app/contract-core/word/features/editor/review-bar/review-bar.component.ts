import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { isFilled } from '../../../engine/fields';
import { EditorMode } from '../../../core/enums/editor-mode.enum';
import { StepDirection } from '../../../core/enums/editor-action.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { ReviewService } from '../../../core/services/review/review.service';
import { CommentLayoutService } from '../../../core/services/comment-layout/comment-layout.service';
import { SigningService } from '../../../core/services/signing/signing.service';
import { TranslatePipe } from '@ngx-translate/core';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { SigningBar } from '../signing-bar/signing-bar.component';

/** Floating bar over the pages: the signing bar while signing, field stepping while checking, change and comment stepping while reviewing. */
@Component({
  selector: 'dc-wce-review-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, IconButton, SigningBar, TranslatePipe],
  templateUrl: './review-bar.component.html',
  styleUrl: './review-bar.component.scss',
})
export class ReviewBar {
  protected readonly session = inject(EditorSessionService);
  protected readonly review = inject(ReviewService);
  protected readonly comments = inject(CommentLayoutService);
  protected readonly signing = inject(SigningService);
  protected readonly Mode = EditorMode;
  protected readonly Step = StepDirection;

  /** Required fields of every recipient, for the check mode. */
  protected readonly reviewProgress = computed(() => {
    this.session.fieldTick();
    const required = this.session.viewRef()?.store.fields.filter((f) => f.required) ?? [];
    return { done: required.filter(isFilled).length, total: required.length };
  });
  protected readonly showReview = computed(
    () => !!this.session.revisions().length || !!this.session.comments().length || this.session.mode() !== EditorMode.Edit,
  );
}

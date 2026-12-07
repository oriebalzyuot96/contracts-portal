import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { FEATURE_GUIDE } from './constants/feature-guide.constants';

/** "What can I do here?": the editor's main features in one list, with a way into the tour. */
@Component({
  selector: 'dc-wce-feature-guide-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Icon, TranslatePipe],
  templateUrl: './feature-guide-dialog.component.html',
  styleUrl: './feature-guide-dialog.component.scss',
})
export class FeatureGuideDialog {
  readonly closed = output<void>();
  readonly tour = output<void>();
  protected readonly features = FEATURE_GUIDE;
}

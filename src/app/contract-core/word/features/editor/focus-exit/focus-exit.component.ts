import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { Button } from '../../../shared/ui/button/button.component';

/** The one control focus mode leaves on screen: a pill that brings the ribbon and panels back, for touch screens with no Escape key. */
@Component({
  selector: 'dc-wce-focus-exit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, TranslatePipe],
  templateUrl: './focus-exit.component.html',
  styleUrl: './focus-exit.component.scss',
})
export class FocusExit {
  protected readonly session = inject(EditorSessionService);
}

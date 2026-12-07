import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { inspectStyles } from '../../../engine/style-inspector';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';

/** Style inspector: where the formatting at the caret comes from, style by style, then what is set directly. */
@Component({
  selector: 'dc-wce-style-inspector-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, TranslatePipe],
  templateUrl: './style-inspector-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class StyleInspectorDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  protected readonly info = inspectStyles(this.session.editor!);
}

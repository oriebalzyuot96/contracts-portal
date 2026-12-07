import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Dropdown } from '../../../../shared/ui/dropdown/dropdown.component';
import { Button } from '../../../../shared/ui/button/button.component';
import { IconButton } from '../../../../shared/ui/icon-button/icon-button.component';
import { TOOLBAR } from '../toolbar.token';

/** The toolbar's Paragraph group: alignment, line spacing, direction and lists. */
@Component({
  selector: 'dc-wce-toolbar-paragraph-tools',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Dropdown, Button, IconButton],
  templateUrl: './toolbar-paragraph-tools.component.html',
  styleUrls: ['../toolbar-controls.scss', './toolbar-paragraph-tools.component.scss'],
})
export class ToolbarParagraphTools {
  protected readonly host = inject(TOOLBAR);
}

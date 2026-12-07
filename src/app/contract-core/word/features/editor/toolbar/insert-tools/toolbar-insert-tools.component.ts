import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Dropdown } from '../../../../shared/ui/dropdown/dropdown.component';
import { FileButton } from '../../../../shared/ui/file-button/file-button.component';
import { IconButton } from '../../../../shared/ui/icon-button/icon-button.component';
import { TOOLBAR } from '../toolbar.token';
import { InsertPart } from './enums/insert-part.enum';

/**
 * The toolbar's Insert tools, in two cards: tables, the Insert menu, pictures and links first, then
 * shapes, objects, references, notes, parts and form fields.
 */
@Component({
  selector: 'dc-wce-toolbar-insert-tools',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Dropdown, FileButton, IconButton],
  templateUrl: './toolbar-insert-tools.component.html',
  styleUrls: ['../toolbar-controls.scss', './toolbar-insert-tools.component.scss'],
})
export class ToolbarInsertTools {
  protected readonly host = inject(TOOLBAR);
  readonly part = input.required<InsertPart>();
  protected readonly Part = InsertPart;
}

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ParagraphBox } from '../../../../core/enums/layout-tools.enum';
import { LayoutToolsService } from '../../../../core/services/layout-tools/layout-tools.service';
import { keepEditorFocus } from '../../../../core/utils/focus.util';
import { IconButton } from '../../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../../shared/ui/text-field/text-field.component';

/** Word's Layout > Paragraph boxes: the indents and the spacing of the paragraphs at the caret, set without a dialog. */
@Component({
  selector: 'dc-wce-layout-boxes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconButton, TextField, TranslatePipe],
  templateUrl: './layout-boxes.component.html',
  styleUrl: './layout-boxes.component.scss',
})
export class LayoutBoxes {
  protected readonly layout = inject(LayoutToolsService);
  protected readonly Box = ParagraphBox;
  protected readonly keepFocus = keepEditorFocus;
}

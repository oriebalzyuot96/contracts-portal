import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ReadAloudService } from '../../../core/services/read-aloud/read-aloud.service';
import { keepEditorFocus } from '../../../core/utils/focus.util';
import { READ_RATES, ReadRate } from '../../../engine/read-aloud-text';
import { Button } from '../../../shared/ui/button/button.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { ReadStatus } from '../../../core/enums/read-aloud.enum';

/** Read Aloud's controls while it reads: pause or resume, stop, and the speed. */
@Component({
  selector: 'dc-wce-read-aloud-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dropdown, Icon, TranslatePipe],
  templateUrl: './read-aloud-bar.component.html',
  styleUrl: './read-aloud-bar.component.scss',
})
export class ReadAloudBar {
  protected readonly ReadStatus = ReadStatus;
  protected readonly reader = inject(ReadAloudService);
  protected readonly keepFocus = keepEditorFocus;
  protected readonly rateOptions: DropdownOption<ReadRate>[] = READ_RATES.map(r => ({
    value: r,
    label: `${r}×`,
    testId: `read-rate-${r}`,
  }));

  protected playPause() {
    if (this.reader.status() === 'paused') this.reader.resume();
    else this.reader.pause();
  }
}

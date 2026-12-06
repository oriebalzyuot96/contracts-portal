import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Tone } from '../../../core/data/data.enums';

@Component({
  selector: 'app-pill',
  templateUrl: './pill.component.html',
  styleUrl: './pill.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-tone]': 'tone()' },
})
export class PillComponent {
  readonly tone = input<Tone>(Tone.Neutral);
  readonly dot = input(true);
}

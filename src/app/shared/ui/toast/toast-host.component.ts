import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Tone } from '../../../core/data/data.enums';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../icon/icon.types';
import { ToastService } from './toast.service';

@Component({
  selector: 'app-toast-host',
  imports: [IconComponent, TranslatePipe],
  templateUrl: './toast-host.component.html',
  styleUrl: './toast-host.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastHostComponent {
  protected readonly service = inject(ToastService);

  protected icon(tone: Tone): IconName {
    if (tone === Tone.Success) return 'check';
    if (tone === Tone.Danger) return 'alert';
    return 'info';
  }
}

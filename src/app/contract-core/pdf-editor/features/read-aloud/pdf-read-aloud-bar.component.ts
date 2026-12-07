import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { TranslateModule } from '@ngx-translate/core';
import { PdfReadAloudService } from './pdf-read-aloud.service';
import { READ_ALOUD_RATES } from './read-aloud.util';

/** The controls of reading aloud, floating over the pages while the reader is open. */
@Component({
  selector: 'dc-pdf-read-aloud-bar',
  standalone: true,
  imports: [MatIcon, TranslateModule],
  templateUrl: './pdf-read-aloud-bar.component.html',
  styleUrl: './pdf-read-aloud-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfReadAloudBarComponent {
  protected readonly reader = inject(PdfReadAloudService);
  protected readonly rates = READ_ALOUD_RATES;

  protected togglePlay(): void {
    if (this.reader.state() === 'playing') this.reader.pause();
    else void this.reader.play();
  }

  protected nextRate(): void {
    const index = this.rates.indexOf(this.reader.rate());
    this.reader.setRate(this.rates[(index + 1) % this.rates.length]);
  }
}

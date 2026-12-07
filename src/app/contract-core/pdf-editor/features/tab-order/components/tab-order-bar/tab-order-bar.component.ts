import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslateModule } from '@ngx-translate/core';
import { PdfEditorContext } from '../../../../services/context/pdf-context.service';
import { PdfTabOrder } from '../../tab-order.service';

/** The Tab order switch of the fields list and, while it is on, the ways to change the order. */
@Component({
  selector: 'dc-pdf-tab-order-bar',
  imports: [TranslateModule, MatIconModule],
  templateUrl: './tab-order-bar.component.html',
  styleUrl: './tab-order-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfTabOrderBarComponent {
  protected readonly tabOrder = inject(PdfTabOrder);
  protected readonly context = inject(PdfEditorContext);
}

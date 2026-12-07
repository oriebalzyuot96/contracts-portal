import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { injectIsRtl } from '../../../safety-shared/feature-direction';
import { SignatureLtvService } from '../../services/signature-ltv/signature-ltv.service';
import { SignatureLtvComponent } from '../signature-ltv/signature-ltv.component';
import { isGeneratedFieldName } from '../../../signatures/signature-labels';

/**
 * The long-term information of every signature in the open document, one block each. It loads
 * the information itself, so a panel only has to place it.
 */
@Component({
  selector: 'dc-pdf-signature-ltv-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, MatIconModule, SignatureLtvComponent],
  templateUrl: './signature-ltv-list.component.html',
  styleUrl: './signature-ltv-list.component.scss',
})
export class SignatureLtvListComponent {
  protected readonly ltv = inject(SignatureLtvService);

  protected readonly rtl = injectIsRtl();
  protected readonly isGeneratedFieldName = isGeneratedFieldName;
  protected readonly working = computed(() => this.ltv.status() === TaskStatus.Working);
  protected readonly failed = computed(() => this.ltv.status() === TaskStatus.Failed);

  constructor() {
    void this.ltv.load();
  }

  protected refresh(): void {
    void this.ltv.load();
  }
}

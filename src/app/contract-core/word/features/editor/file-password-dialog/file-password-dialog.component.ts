import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { PasswordAsk } from '../../../core/enums/password-ask.enum';
import { SecureFileService } from '../../../core/services/secure-file/secure-file.service';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

/** Asks for the password of an encrypted file, or whether a save keeps it. A bottom sheet on phones. */
@Component({
  selector: 'dc-wce-file-password-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, TextField, TranslatePipe],
  templateUrl: './file-password-dialog.component.html',
  styleUrl: './file-password-dialog.component.scss',
})
export class FilePasswordDialog {
  protected readonly secure = inject(SecureFileService);
  protected readonly Ask = PasswordAsk;
  protected readonly password = signal('');

  protected submit(value = this.password()) {
    if (!value || this.secure.request()?.busy) return;
    this.secure.respond(value);
  }

  protected close() {
    this.secure.respond(null);
  }
}

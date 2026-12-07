import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { VOICE_DICTIONARY_MAX_LENGTH } from '../../../core/services/dictation/constants/voice-dictionary.constants';
import { VoiceDictionaryService } from '../../../core/services/dictation/voice-dictionary.service';
import { FeedbackService } from '../../../core/services/feedback/feedback.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

/**
 * The personal dictation dictionary: "heard → write" corrections for words the recogniser gets
 * wrong (a company or person's name), and custom words always written in their own spelling.
 */
@Component({
  selector: 'dc-wce-voice-dictionary-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, IconButton, TextField, TranslatePipe],
  templateUrl: './voice-dictionary-dialog.component.html',
  styleUrl: './voice-dictionary-dialog.component.scss',
})
export class VoiceDictionaryDialog {
  protected readonly dictionary = inject(VoiceDictionaryService);
  private readonly feedback = inject(FeedbackService);
  readonly closed = output<void>();
  protected readonly maxLength = VOICE_DICTIONARY_MAX_LENGTH;
  protected readonly heard = signal('');
  protected readonly write = signal('');
  protected readonly word = signal('');

  protected addCorrection() {
    if (!this.heard().trim() || !this.write().trim()) return;
    if (!this.dictionary.addCorrection(this.heard(), this.write())) return this.feedback.info('WORD_EDITOR_VOICE_DICTIONARY_FULL');
    this.heard.set('');
    this.write.set('');
  }

  protected addWord() {
    if (!this.word().trim()) return;
    if (!this.dictionary.addWord(this.word())) return this.feedback.info('WORD_EDITOR_VOICE_DICTIONARY_FULL');
    this.word.set('');
  }
}

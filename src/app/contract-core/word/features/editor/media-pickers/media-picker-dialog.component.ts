import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { ObjectCommandsService } from '../../../core/services/object-commands/object-commands.service';
import { EmojiPicker } from './emoji-picker.component';
import { GifPicker } from './gif-picker.component';
import type { GifItem } from './gif.data';

/** Opens the Mashroo3Hub-style emoji or GIF picker anchored to this shell (body-mounted overlay). */
@Component({
  selector: 'dc-wce-media-picker-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EmojiPicker, GifPicker, TranslatePipe],
  template: `
    <div
      class="wce-media-picker-sr"
      #anchor
      tabindex="-1"
      [attr.aria-label]="(kind() === 'gif' ? 'GIF_PICKER_TITLE' : 'EMOJI_PICKER') | translate"
    ></div>
    @if (kind() === 'emoji') {
      <dc-wce-emoji-picker
        [open]="open()"
        [anchor]="anchorEl()"
        (picked)="onEmoji($event)"
        (closed)="closed.emit()"
      />
    } @else {
      <dc-wce-gif-picker
        [open]="open()"
        [anchor]="anchorEl()"
        (picked)="onGif($event)"
        (closed)="closed.emit()"
      />
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    .wce-media-picker-sr {
      position: fixed;
      top: 50%;
      left: 50%;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
    }
  `,
})
export class MediaPickerDialog {
  readonly kind = input.required<'emoji' | 'gif'>();
  readonly closed = output<void>();

  private readonly commands = inject(EditorCommandsService);
  private readonly objects = inject(ObjectCommandsService);
  private readonly anchorRef = viewChild.required<ElementRef<HTMLElement>>('anchor');

  protected readonly open = signal(true);

  protected anchorEl(): HTMLElement {
    return this.anchorRef().nativeElement;
  }

  protected onEmoji(char: string): void {
    this.commands.insertSpecialChar(char);
    this.closed.emit();
  }

  protected onGif(item: GifItem): void {
    void this.objects.insertGif(item).finally(() => this.closed.emit());
  }
}
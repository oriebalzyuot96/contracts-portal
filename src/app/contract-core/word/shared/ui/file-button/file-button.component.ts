import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Icon } from '../icon/icon.component';
import { IconNameRef } from '../icon/icon-name.enum';
import { FileButtonLook, FileButtonLookRef } from './file-button.types';

/**
 * Opens the file chooser and emits the chosen file. As a drop area or a button its text is
 * projected; as an icon button the label is its accessible name and tooltip.
 */
@Component({
  selector: 'dc-wce-file-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { '[attr.label]': 'null', '[attr.title]': 'null', '[class.wce-inline]': 'look() !== Look.Area' },
  templateUrl: './file-button.component.html',
  styleUrl: './file-button.component.scss',
})
export class FileButton {
  readonly accept = input('*/*');
  /** On a phone or tablet, opens the camera instead of the file list: 'environment' for the back camera, 'user' for the front one. */
  readonly capture = input<string | null>(null);
  readonly icon = input<IconNameRef | null>(null);
  readonly testId = input<string | null>(null);
  /** Test id of the visible box around the hidden file input. */
  readonly boxTestId = input<string | null>(null);
  readonly label = input<string | null>(null);
  readonly title = input<string | null>(null);
  readonly look = input<FileButtonLookRef>(FileButtonLook.Area);
  readonly disabled = input(false);
  readonly busy = input(false);
  /** Lets several files be chosen at once; they all come out of `filesChosen`, the first also out of `fileChosen`. */
  readonly multiple = input(false);
  readonly fileChosen = output<File>();
  readonly filesChosen = output<File[]>();
  protected readonly Look = FileButtonLook;

  protected readonly boxClass = computed(() => {
    switch (this.look()) {
      case FileButtonLook.Icon: return 'wce-icon-btn wce-file-icon';
      case FileButtonLook.Button: return 'wce-btn wce-ghost wce-file-btn';
      default: return 'wce-file';
    }
  });

  protected read(e: Event): void {
    const el = e.target as HTMLInputElement;
    const files = Array.from(el.files ?? []);
    el.value = '';
    if (!files.length) return;
    this.fileChosen.emit(files[0]);
    this.filesChosen.emit(files);
  }
}

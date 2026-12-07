import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ThumbnailStyle } from '../../../core/enums/thumbnail-style.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { ThumbnailStyleService } from '../../../core/services/thumbnail-style/thumbnail-style.service';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';

/** The top of the page thumbnails: the title, the Classic / Modern choice, and a page box in the Pages sheet. */
@Component({
  selector: 'dc-wce-thumbs-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconButton, TranslatePipe],
  templateUrl: './thumbs-head.component.html',
  styleUrl: './thumbs-head.component.scss',
})
export class ThumbsHead {
  protected readonly Style = ThumbnailStyle;
  protected readonly style = inject(ThumbnailStyleService);
  protected readonly session = inject(EditorSessionService);
  readonly titleKey = input.required<string>();
  readonly closed = output<void>();

  protected go(event: Event, box: HTMLInputElement): void {
    event.preventDefault();
    const digits = box.value.replace(/[٠-٩۰-۹]/g, d =>
      String(d.charCodeAt(0) & 0xf)
    );
    const wanted = Number(digits.replace(/[^\d]/g, ''));
    box.value = '';
    const view = this.session.view;
    if (!view || wanted < 1) return;
    view.scrollToPage(Math.min(wanted, this.session.pageCount()));
    this.closed.emit();
  }

  protected selectAll(event: Event): void {
    (event.target as HTMLInputElement).select();
  }
}

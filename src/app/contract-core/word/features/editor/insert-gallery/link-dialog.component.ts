import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { linkDraft, linkTargets } from '../../../engine/link-edit';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { InsertGalleryService } from '../../../core/services/insert-gallery/insert-gallery.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { LinkTo, Place } from './types/link-dialog.types';


const MAX_TEXT = 255;

/**
 * Word's Insert Hyperlink: the text to display, a web or mail address or a place in this document
 * (a heading or a bookmark), and a ScreenTip. Opens on the link at the caret to edit or remove it.
 */
@Component({
  selector: 'dc-wce-link-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Icon, Segmented, TextField, TranslatePipe],
  templateUrl: './link-dialog.component.html',
  styleUrl: './link-dialog.component.scss',
})
export class LinkDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly svc = inject(InsertGalleryService);
  private readonly commands = inject(EditorCommandsService);
  private readonly t = inject(I18nService).t.bind(inject(I18nService));
  protected readonly maxText = MAX_TEXT;

  private readonly draft = linkDraft(this.session.editor!);
  private readonly targets = linkTargets(this.session.editor!);
  protected readonly editing = this.draft.editing;
  protected readonly canSetText = this.draft.canSetText;
  protected readonly places: Place[] = [
    ...this.targets.headings.map(h => ({ kind: 'heading' as const, ...h })),
    ...this.targets.bookmarks.map(b => ({ kind: 'bookmark' as const, ...b })),
  ];

  protected readonly to = signal<LinkTo>(this.draft.anchor ? 'place' : 'web');
  protected readonly text = signal(this.draft.text);
  protected readonly url = signal(this.draft.url);
  protected readonly tip = signal(this.draft.tip);
  protected readonly place = signal<Place | null>(this.startPlace());
  /** The text follows the chosen place until the person types their own. */
  private textTouched = !!this.draft.text;

  protected readonly kinds: SegmentOption<LinkTo>[] = [
    { value: 'web', label: this.t('WORD_EDITOR_LINK_TO_WEB'), icon: 'globe', testId: 'link-to-web' },
    { value: 'place', label: this.t('WORD_EDITOR_LINK_TO_PLACE'), icon: 'bookmark', testId: 'link-to-place' },
  ];
  protected readonly ready = computed(() => (this.to() === 'web' ? !!this.url().trim() : !!this.place()));

  private startPlace(): Place | null {
    const anchor = this.draft.anchor;
    if (!anchor) return null;
    const bookmark = this.places.find(p => p.kind === 'bookmark' && p.name === anchor);
    if (bookmark) return bookmark;
    const at = this.session.editor!.bookmarkPos(anchor);
    return this.places.find(p => p.kind === 'heading' && p.pid === at?.pid) ?? { kind: 'bookmark', name: anchor, text: '' };
  }

  protected typeText(value: string): void {
    this.textTouched = true;
    this.text.set(value);
  }

  protected pick(p: Place): void {
    this.place.set(p);
    if (!this.textTouched && this.canSetText) this.text.set(p.kind === 'heading' ? p.text : p.text || p.name);
  }

  protected isPicked(p: Place): boolean {
    const now = this.place();
    if (!now || now.kind !== p.kind) return false;
    return now.kind === 'heading' ? now.pid === (p as typeof now).pid : now.name === (p as typeof now).name;
  }

  protected apply(): void {
    if (!this.ready()) return;
    const p = this.to() === 'place' ? this.place() : null;
    const done = this.svc.applyLink({
      text: this.canSetText ? this.text() : '',
      url: p ? '' : this.url(),
      anchor: p?.kind === 'bookmark' ? p.name : '',
      heading: p?.kind === 'heading' ? p.pid : undefined,
      tip: this.tip(),
    });
    if (done) this.closed.emit();
  }

  protected remove(): void {
    this.commands.removeLink();
    this.closed.emit();
  }
}

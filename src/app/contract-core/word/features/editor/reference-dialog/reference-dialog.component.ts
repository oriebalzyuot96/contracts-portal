import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  EditorCommandsService,
  ReferenceTarget,
} from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { IconNameRef } from '../../../shared/ui/icon/icon-name.enum';
import { TranslationKey } from '../../../core/i18n/translation-key';
import {
  ReferenceDialogMode,
  ReferenceDialogModeRef,
  ReferenceShow,
  ReferenceSource,
} from '../../../core/enums/reference-dialog.enum';

/** Same rule as the engine: a letter, then letters, digits or underscores, 40 at most. */
const NAME = /^\p{L}[\p{L}\p{N}_]{0,39}$/u;

/** A caption is pointed at as a heading is: through a hidden bookmark around its paragraph. */
const EMPTY: Record<
  ReferenceSource,
  { icon: IconNameRef; heading: TranslationKey; hint: TranslationKey }
> = {
  [ReferenceSource.Heading]: {
    icon: 'outline',
    heading: 'WORD_EDITOR_NAVIGATION_EMPTY',
    hint: 'WORD_EDITOR_NAVIGATION_HINT',
  },
  [ReferenceSource.Bookmark]: {
    icon: 'bookmark',
    heading: 'WORD_EDITOR_BOOKMARK_NONE',
    hint: 'WORD_EDITOR_BOOKMARK_HINT',
  },
  [ReferenceSource.Caption]: {
    icon: 'text',
    heading: 'WORD_EDITOR_REF_CAPTIONS_NONE',
    hint: 'WORD_EDITOR_REF_CAPTIONS_HINT',
  },
};

/** A bookmark name suggested from the selected words, as Word leaves it to the user but contracts reuse clause titles. */
function suggestName(text: string): string {
  const words = text
    .trim()
    .replace(/[^\p{L}\p{N}\s_]/gu, '')
    .split(/\s+/)
    .filter(Boolean);
  const name = words.join('_').slice(0, 40);
  return /^\p{L}/u.test(name) ? name : '';
}

/**
 * Word's Bookmark dialog (add one at the selection, go to or delete the others) and Cross-reference
 * dialog (point at a heading or a bookmark, shown as its text or its page number).
 */
@Component({
  selector: 'dc-wce-reference-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, EmptyState, IconButton, Segmented, TextField, TranslatePipe],
  templateUrl: './reference-dialog.component.html',
  styleUrl: './reference-dialog.component.scss',
})
export class ReferenceDialog {
  protected readonly Mode = ReferenceDialogMode;
  protected readonly Source = ReferenceSource;
  readonly mode = input.required<ReferenceDialogModeRef>();
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  private readonly tick = signal(0);
  protected readonly bookmarks = computed(() => {
    this.tick();
    return this.session.editor?.bookmarkList() ?? [];
  });
  protected readonly headings = computed(() => this.session.editor?.headings() ?? []);
  protected readonly captions = computed(() => this.session.editor?.captions() ?? []);

  protected readonly name = signal(suggestName(this.session.editor?.selectedText?.() ?? ''));
  protected readonly nameValid = computed(() => NAME.test(this.name()));
  protected readonly nameTaken = computed(() => this.bookmarks().some(b => b.name === this.name()));

  protected readonly source = signal<ReferenceSource>(
    this.headings().length ? ReferenceSource.Heading : ReferenceSource.Bookmark
  );
  protected readonly show = signal<ReferenceShow>(ReferenceShow.Text);
  protected readonly picked = signal<string | null>(null);

  protected readonly sourceOptions: SegmentOption<ReferenceSource>[] = [
    {
      value: ReferenceSource.Heading,
      label: this.t('WORD_EDITOR_REF_HEADINGS'),
      testId: 'ref-source-heading',
    },
    {
      value: ReferenceSource.Bookmark,
      label: this.t('WORD_EDITOR_REF_BOOKMARKS'),
      testId: 'ref-source-bookmark',
    },
    {
      value: ReferenceSource.Caption,
      label: this.t('WORD_EDITOR_REF_CAPTIONS'),
      testId: 'ref-source-caption',
    },
  ];
  protected readonly showOptions: SegmentOption<ReferenceShow>[] = [
    {
      value: ReferenceShow.Text,
      label: this.t('WORD_EDITOR_REF_AS_TEXT'),
      testId: 'ref-show-text',
    },
    {
      value: ReferenceShow.Page,
      label: this.t('WORD_EDITOR_REF_AS_PAGE'),
      testId: 'ref-show-page',
    },
  ];
  /** The list the cross-reference picks from, as keys and labels. */
  protected readonly targets = computed(() => {
    if (this.source() === ReferenceSource.Caption)
      return this.captions().map(c => ({ key: 'c:' + c.pid, label: c.text, level: 0 }));
    return this.source() === 'heading'
      ? this.headings().map(h => ({
          key: 'h:' + h.pid,
          label: h.text,
          level: Math.min(h.level, 3),
        }))
      : this.bookmarks().map(b => ({
          key: 'b:' + b.name,
          label: b.text ? `${b.name} — ${b.text}` : b.name,
          level: 0,
        }));
  });
  /** What the empty list says for each kind of target. */
  protected readonly empty = computed(() => EMPTY[this.source()]);

  protected setSource(s: ReferenceSource) {
    this.source.set(s);
    this.picked.set(null);
  }

  protected add(): void {
    if (!this.nameValid()) return;
    if (this.commands.addBookmark(this.name())) this.closed.emit();
  }

  protected goTo(name: string): void {
    this.commands.goToBookmark(name);
    this.closed.emit();
  }

  protected remove(name: string): void {
    this.commands.removeBookmark(name);
    this.tick.update(n => n + 1);
  }

  protected insert(): void {
    const key = this.picked();
    if (!key) return;
    const target: ReferenceTarget = !key.startsWith('b:')
      ? { kind: 'heading', pid: +key.slice(2) }
      : { kind: 'bookmark', name: key.slice(2) };
    this.commands.insertCrossReference(target, this.show());
    this.closed.emit();
  }
}

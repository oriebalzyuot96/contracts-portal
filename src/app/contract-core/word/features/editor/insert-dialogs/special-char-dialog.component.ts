import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { StorageKey } from '../../../core/enums/storage-key.enum';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { StorageService } from '../../../core/services/storage/storage.service';
import {
  allChars,
  blockChars,
  CharBlock,
  charEntry,
  codeLabel,
  pushRecent,
  searchChars,
  SpecialChar,
  toggleFavourite,
} from '../../../engine/special-chars';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { isSavedSpecialChars } from './special-char-dialog.types';
import { SavedSpecialChars } from './models/special-char-dialog.model';

/**
 * Special character: browse the Unicode blocks contracts use (punctuation, currency, Arabic,
 * mathematics, arrows, shapes), search by character, name or hex code, and insert one or several
 * in a row. Recently used and favourite characters are kept in the browser.
 */
@Component({
  selector: 'dc-wce-special-char-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, TextField, TranslatePipe],
  templateUrl: './special-char-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class SpecialCharDialog {
  readonly closed = output<void>();
  /** The block to open on, such as the emoji; recent characters or punctuation by default. */
  readonly initialBlock = input<string | null>(null);
  private readonly commands = inject(EditorCommandsService);
  private readonly storage = inject(StorageService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  private readonly saved = signal<SavedSpecialChars>(
    this.storage.readJson(StorageKey.SpecialChars, { recent: [], favourites: [] }, isSavedSpecialChars)
  );
  private readonly everything = allChars();
  protected readonly block = linkedSignal<string>(
    () => this.initialBlock() ?? (this.saved().recent.length ? CharBlock.Recent : CharBlock.Punctuation)
  );
  protected readonly query = signal('');
  protected readonly selected = signal<SpecialChar | null>(null);

  protected readonly blockOptions: DropdownOption<string>[] = [
    { value: CharBlock.Recent, label: this.t('WORD_EDITOR_SPECIAL_RECENT'), testId: 'block-recent' },
    {
      value: CharBlock.Favourites,
      label: this.t('WORD_EDITOR_SPECIAL_FAVOURITES'),
      testId: 'block-favourites',
    },
    { value: CharBlock.All, label: this.t('WORD_EDITOR_SPECIAL_ALL'), testId: 'block-all' },
    ...[
      [CharBlock.Punctuation, 'WORD_EDITOR_SPECIAL_PUNCTUATION'],
      [CharBlock.Currency, 'WORD_EDITOR_SPECIAL_CURRENCY'],
      [CharBlock.Arabic, 'WORD_EDITOR_SPECIAL_ARABIC'],
      [CharBlock.Math, 'WORD_EDITOR_SPECIAL_MATH'],
      [CharBlock.Arrows, 'WORD_EDITOR_SPECIAL_ARROWS'],
      [CharBlock.Letterlike, 'WORD_EDITOR_SPECIAL_LETTERLIKE'],
      [CharBlock.Shapes, 'WORD_EDITOR_SPECIAL_SHAPES'],
      [CharBlock.Latin, 'WORD_EDITOR_SPECIAL_LATIN'],
      [CharBlock.Greek, 'WORD_EDITOR_SPECIAL_GREEK'],
      [CharBlock.Emoji, 'WORD_EDITOR_SPECIAL_EMOJI'],
    ].map(([value, key]) => ({ value, label: this.t(key), testId: 'block-' + value })),
  ];

  private readonly byChar = computed(() => new Map(this.everything.map(c => [c.char, c])));
  private readonly listed = computed<SpecialChar[]>(() => {
    const block = this.query().trim() ? CharBlock.All : this.block();
    const lookup = this.byChar();
    const fromList = (list: string[]) =>
      list.map(c => lookup.get(c) ?? charEntry(c.codePointAt(0) ?? 0));
    if (block === CharBlock.Recent) return fromList(this.saved().recent);
    if (block === CharBlock.Favourites) return fromList(this.saved().favourites);
    if (block === CharBlock.All) return this.everything;
    return blockChars(block);
  });
  protected readonly shown = computed(() => searchChars(this.listed(), this.query()));
  protected readonly favourite = computed(
    () => !!this.selected() && this.saved().favourites.includes(this.selected()!.char)
  );
  protected readonly code = computed(() => (this.selected() ? codeLabel(this.selected()!.char) : ''));

  protected pick(c: SpecialChar): void {
    this.selected.set(c);
  }

  protected insert(c: SpecialChar | null = this.selected()): void {
    if (!c) return;
    this.commands.insertSpecialChar(c.char);
    this.remember({ ...this.saved(), recent: pushRecent(this.saved().recent, c.char) });
  }

  protected toggleFavourite(): void {
    const c = this.selected();
    if (!c) return;
    this.remember({ ...this.saved(), favourites: toggleFavourite(this.saved().favourites, c.char) });
  }

  private remember(next: SavedSpecialChars): void {
    this.saved.set(next);
    this.storage.writeJson(StorageKey.SpecialChars, next);
  }
}

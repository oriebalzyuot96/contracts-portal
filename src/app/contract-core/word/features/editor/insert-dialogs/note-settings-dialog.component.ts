import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import type { NoteKindSettings, NotePos, NoteRestart } from '../../../engine/note-settings';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { END_POS_CHOICES, FOOT_POS_CHOICES, NOTE_FORMAT_CHOICES, NOTE_RESTART_CHOICES, NOTE_RESTART_PAGE_CHOICE } from './constants/note-settings-dialog.constants';

/**
 * Footnote and endnote settings: the number format of the marks (numbers, letters, Roman numerals,
 * Arabic letters, Arabic-Indic digits, Chicago symbols), the first number, and whether the count
 * starts again in each section.
 */
@Component({
  selector: 'dc-wce-note-settings-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, TextField, TranslatePipe],
  templateUrl: './note-settings-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class NoteSettingsDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);

  private readonly current = this.session.editor!.noteSettings();
  protected readonly foot = signal<NoteKindSettings>({ ...this.current.foot });
  protected readonly end = signal<NoteKindSettings>({ ...this.current.end });
  protected readonly kinds = [
    { id: 'foot', title: 'WORD_EDITOR_NOTE_SETTINGS_FOOT', state: this.foot },
    { id: 'end', title: 'WORD_EDITOR_NOTE_SETTINGS_END', state: this.end },
  ] as const;
  protected readonly formats: DropdownOption<string>[] = NOTE_FORMAT_CHOICES.map(c => ({
    value: c.value,
    label: this.i18n.t(c.key as never),
    testId: 'note-fmt-' + c.value,
  }));
  private readonly option = (c: { value: string; key: string }, id: string): DropdownOption<string> => ({
    value: c.value,
    label: this.i18n.t(c.key as never),
    testId: `${id}-${c.value}`,
  });
  protected readonly restartsFoot = [...NOTE_RESTART_CHOICES, NOTE_RESTART_PAGE_CHOICE].map(c => this.option(c, 'note-restart'));
  protected readonly restarts = NOTE_RESTART_CHOICES.map(c => this.option(c, 'note-restart'));
  protected readonly positions = {
    foot: FOOT_POS_CHOICES.map(c => this.option(c, 'note-pos')),
    end: END_POS_CHOICES.map(c => this.option(c, 'note-pos')),
  };

  protected set(id: 'foot' | 'end', change: Partial<NoteKindSettings>): void {
    (id === 'foot' ? this.foot : this.end).update(s => ({ ...s, ...change }));
  }

  protected setStart(id: 'foot' | 'end', text: string): void {
    const n = Math.floor(Number(text));
    if (Number.isFinite(n) && n >= 1) this.set(id, { start: Math.min(n, 9999) });
  }

  protected setRestart(id: 'foot' | 'end', value: string): void {
    this.set(id, { restart: value as NoteRestart });
  }

  protected setPos(id: 'foot' | 'end', value: string): void {
    this.set(id, { pos: value as NotePos });
  }

  protected apply(): void {
    this.commands.applyNoteSettings({ foot: this.foot(), end: this.end() });
    this.closed.emit();
  }
}

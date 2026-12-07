import { inject, Injectable, signal } from '@angular/core';
import { ControlOption, ControlProps, editable } from '../../../engine/content-controls';
import { LockRefusal } from '../../../engine/control-locks';
import { Pos } from '../../../engine/model';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import type { ControlRequest } from './types/form-controls.types';
import { FormControlAction } from '../../enums/form-control-action.enum';
import { ControlKind } from '../../../engine/content-controls.enum';
import { placeholderPng } from '../../../engine/control-kinds';
import { I18nService } from '../i18n/i18n.service';
import { TranslationKey } from '../../i18n/translation-key';
import { pickFile } from '../../utils/pick-file.util';

const PLACEHOLDER_SIDE_PX = 96;

/**
 * Word content controls in the text: inserting check boxes, drop-down lists and date pickers, and
 * filling them. A click on a check box ticks it; a click on a list or a date opens a chooser.
 * Locked controls (w:lock) refuse what their lock forbids, with a notice.
 */
@Injectable()
export class FormControlsService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  readonly request = signal<ControlRequest | null>(null);

  insert(action: string): void {
    if (action === FormControlAction.Properties) return this.openProperties();
    if (!this.session.editor || this.session.refuseReadOnlyNamed() || this.session.untracked()) return;
    if (action === FormControlAction.Checkbox)
      this.session.run(e => e.insertControl(ControlKind.Checkbox, ''));
    else if (action === FormControlAction.Date)
      this.session.run(e => e.insertControl(ControlKind.Date, ''));
    else if (action === FormControlAction.List) this.request.set({ mode: 'insert-list' });
    else if (action === FormControlAction.Text || action === FormControlAction.RichText) {
      const prompt = this.i18n.t('WORD_EDITOR_CONTROL_TEXT_PROMPT');
      this.session.run(e => e.insertTextControl(action === FormControlAction.RichText, '', prompt));
      this.inserted(action === FormControlAction.RichText ? 'WORD_EDITOR_CONTROL_RICH_TEXT' : 'WORD_EDITOR_CONTROL_TEXT');
    } else if (action === FormControlAction.Picture) void this.insertPicture();
    else if (action === FormControlAction.ChangePicture) void this.choosePicture();
    else if (action === FormControlAction.RepeatingSection) {
      const alias = this.i18n.t('WORD_EDITOR_CONTROL_REPEATING_ALIAS');
      let done = false;
      this.session.run(e => (done = e.insertRepeatingSection(alias)));
      if (done) this.inserted('WORD_EDITOR_CONTROL_REPEATING');
      else this.feedback.info('WORD_EDITOR_CONTROL_REPEATING_REFUSED');
    }
  }

  /** Says which control went in, so an insertion that draws nothing new (a section around a paragraph) still shows. */
  private inserted(name: TranslationKey): void {
    this.feedback.info('WORD_EDITOR_CONTROL_INSERTED', { name: this.i18n.t(name) });
  }

  /** A picture control showing a grey placeholder picture until one is chosen. */
  private async insertPicture(): Promise<void> {
    const { doc, editor } = this.session;
    if (!doc || !editor) return;
    try {
      const blob = new Blob([placeholderPng() as BlobPart], { type: 'image/png' });
      const { relId, src } = await doc.addImage(blob, 'picture-control.png', editor.story);
      const { imageRun } = await import('../../../engine/object-make');
      const run = imageRun(relId, '', PLACEHOLDER_SIDE_PX, PLACEHOLDER_SIDE_PX);
      this.session.run(e => e.insertPictureControl(run, src, relId, PLACEHOLDER_SIDE_PX, PLACEHOLDER_SIDE_PX, ''));
      this.inserted('WORD_EDITOR_CONTROL_PICTURE');
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_IMAGE');
    }
  }

  /** Lets the user choose a picture for the picture control at the caret; the control keeps its width. */
  async choosePicture(): Promise<void> {
    const { doc, editor } = this.session;
    const c = editor?.controlAt();
    if (!doc || !editor || this.session.refuseReadOnly()) return;
    if (c?.kind !== ControlKind.Picture) return this.feedback.info('WORD_EDITOR_CONTROL_NONE_HERE');
    if (!editable(c.lock)) return this.locked(LockRefusal.Edit);
    const file = await pickFile('image/*');
    if (!file) return;
    try {
      const pos = { ...editor.sel.focus };
      const { relId, src } = await doc.addImage(file, file.name, editor.story);
      const bitmap = await createImageBitmap(file);
      const ratio = bitmap.height / bitmap.width;
      bitmap.close();
      this.session.run(e => e.setPictureControlSource(pos, relId, src, ratio));
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_IMAGE');
    }
  }

  insertList(title: string, lines: string[]): void {
    const options = lines
      .map(l => l.trim())
      .filter(Boolean)
      .map(text => ({ text, value: text }));
    if (options.length)
      this.session.run(e => e.insertControl(ControlKind.Dropdown, title.trim(), options));
    this.close();
  }

  /** The caret is in a control the user clicked. */
  clicked(): void {
    const ed = this.session.editor;
    const c = ed?.controlAt();
    if (!ed || !c || !this.session.canEdit()) return;
    if (c.kind !== ControlKind.Text && !editable(c.lock)) return this.locked(LockRefusal.Edit);
    const pos = { ...ed.sel.focus };
    if (c.kind === ControlKind.Picture) void this.choosePicture();
    else if (c.kind === ControlKind.Checkbox)
      this.session.run(e => e.setControlValue(pos, { checked: !c.checked }));
    else if (c.kind === ControlKind.Dropdown && c.options.length) {
      this.request.set({ mode: 'pick', pos, title: c.title, options: c.options, current: c.value });
    } else if (c.kind === ControlKind.Date) {
      this.request.set({
        mode: 'date',
        pos,
        title: c.title,
        date: c.date ?? new Date().toISOString().slice(0, 10),
      });
    }
  }

  /** Opens the properties of the control at the caret, or says there is none. */
  openProperties(): void {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly()) return;
    const c = ed.controlAt();
    if (!c) return this.feedback.info('WORD_EDITOR_CONTROL_NONE_HERE');
    this.request.set({
      mode: 'properties',
      pos: { ...ed.sel.focus },
      kind: c.kind,
      props: {
        title: c.title,
        tag: c.tag,
        lock: c.lock,
        placeholder: c.showingPlaceholder ? ed.controlTextOf(c) : '',
        options: c.options.map(o => ({ ...o })),
        combo: c.combo,
        defaultValue: c.value,
        dateFormat: c.dateFormat,
        calendar: c.calendar,
        lang: c.lang,
        checkedSymbol: c.checkedSymbol,
        uncheckedSymbol: c.uncheckedSymbol,
      },
    });
  }

  applyProperties(pos: Pos, props: ControlProps): void {
    const options = props.options
      .map(o => ({ text: o.text.trim(), value: o.value.trim() || o.text.trim() }))
      .filter(o => o.text);
    this.session.run(e => e.setControlProps(pos, { ...props, options }));
    this.close();
  }

  /** The notice for a change a control's lock refused. */
  locked(reason: LockRefusal): void {
    this.feedback.info(
      reason === LockRefusal.Delete
        ? 'WORD_EDITOR_CONTROL_LOCKED_DELETE'
        : 'WORD_EDITOR_CONTROL_LOCKED_EDIT'
    );
  }

  pick(pos: Pos, option: ControlOption): void {
    this.session.run(e => e.setControlValue(pos, { option }));
    this.close();
  }

  setDate(pos: Pos, date: string): void {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) this.session.run(e => e.setControlValue(pos, { date }));
    this.close();
  }

  close(): void {
    this.request.set(null);
    this.session.focus();
  }
}

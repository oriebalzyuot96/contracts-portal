import { inject, Injectable, signal } from '@angular/core';
import { TranslationKey } from '../../i18n/translation-key';
import { ScheduleSlot } from '../../utils/schedule.util';
import { DocxError, DocxErrorReason } from '../../../engine/errors';
import { I18nService } from '../i18n/i18n.service';
import { TranslationParams } from '../i18n/types/i18n.types';
import { SoundService } from '../sound/sound.service';
import { Cue } from '../../enums/cue.enum';
import { ToastAction } from '../../models/toast.models';

/** Messages for the reasons the engine gives when a document cannot be used. */
const DOCX_ERROR_KEYS: Record<DocxErrorReason, TranslationKey> = {
  [DocxErrorReason.Protected]: 'WORD_EDITOR_ERR_DOC_PROTECTED',
  [DocxErrorReason.NotWord]: 'WORD_EDITOR_ERR_DOC_NOT_WORD',
  [DocxErrorReason.NoBody]: 'WORD_EDITOR_ERR_DOC_NO_BODY',
  [DocxErrorReason.ImageType]: 'WORD_EDITOR_ERR_IMAGE_TYPE',
  [DocxErrorReason.BadXml]: 'WORD_EDITOR_ERR_DOC_BAD_XML',
  [DocxErrorReason.DocEncrypted]: 'WORD_EDITOR_ERR_DOC_ENCRYPTED',
  [DocxErrorReason.DocTooOld]: 'WORD_EDITOR_ERR_DOC_TOO_OLD',
  [DocxErrorReason.WrongPassword]: 'WORD_EDITOR_ERR_DOC_WRONG_PASSWORD',
  [DocxErrorReason.EncryptionUnsupported]: 'WORD_EDITOR_ERR_DOC_ENCRYPTION_UNSUPPORTED',
  [DocxErrorReason.Damaged]: 'WORD_EDITOR_ERR_DOC_DAMAGED',
  [DocxErrorReason.TooLarge]: 'WORD_EDITOR_ERR_DOC_TOO_LARGE',
  [DocxErrorReason.UnsafeXml]: 'WORD_EDITOR_ERR_DOC_UNSAFE_XML',
};

/** How long a notice stays before it fades by itself. */
const NOTICE_MS = 4500;
/** A notice with an action (Undo) stays longer, so there is time to reach it. */
const ACTION_NOTICE_MS = 6000;

/**
 * The one toast stack: a short notice that fades by itself, and an error that stays until closed.
 * Callers pass translation keys; engine errors carry a reason that maps to a key.
 */
@Injectable()
export class FeedbackService {
  private readonly i18n = inject(I18nService);
  private readonly fade = new ScheduleSlot();
  private readonly sound = inject(SoundService);
  readonly notice = signal('');
  readonly error = signal('');
  /** Whether the current notice reports a finished outcome (a tick) or is plain information. */
  readonly noticeSuccess = signal(false);
  /** The current notice's action, such as Undo after a delete. */
  readonly action = signal<ToastAction | null>(null);

  info(key: TranslationKey, params?: TranslationParams, action: ToastAction | null = null): void {
    this.noticeSuccess.set(false);
    this.notice.set(this.i18n.t(key, params));
    this.action.set(action);
    this.fadeLater();
  }

  private fadeLater(): void {
    this.fade.after(() => {
      this.notice.set('');
      this.action.set(null);
    }, this.action() ? ACTION_NOTICE_MS : NOTICE_MS);
  }

  /** Pointer or focus on the notice keeps it up; leaving it starts its time again. */
  hold(on: boolean): void {
    if (!this.notice()) return;
    if (on) this.fade.cancel();
    else this.fadeLater();
  }

  /** Runs the notice's action, when it still applies, and closes the notice. */
  act(): void {
    const a = this.action();
    this.fade.cancel();
    this.notice.set('');
    this.action.set(null);
    if (a && (a.valid?.() ?? true)) a.run();
  }

  /** Drops the action of a notice that no longer applies (the document changed since). */
  revalidate(): void {
    const a = this.action();
    if (a?.valid && !a.valid()) this.action.set(null);
  }

  /** A notice for a finished outcome (saved, signing complete), with the success cue. */
  success(key: TranslationKey, params?: TranslationParams): void {
    this.info(key, params);
    this.noticeSuccess.set(true);
    this.sound.play(Cue.Success);
  }

  /** Shows why a document could not be used, or the fallback key's text for any other failure. */
  fail(err: unknown, fallback: TranslationKey): void {
    this.error.set(this.i18n.t(err instanceof DocxError ? DOCX_ERROR_KEYS[err.reason] : fallback));
    this.sound.play(Cue.Error);
  }

  clear(): void {
    this.fade.cancel();
    this.notice.set('');
    this.action.set(null);
    this.error.set('');
  }

  clearError(): void {
    this.error.set('');
  }
}

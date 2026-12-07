import { inject, Injectable, signal } from '@angular/core';
import { isFilled, SignatureField } from '../../../engine/fields';
import { EditorMode } from '../../enums/editor-mode.enum';
import { StepDirection } from '../../enums/editor-action.enum';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';

/** Barcode and QR fields take this many characters of the field id as their value. */
const CODE_LENGTH = 13;

/** Signing and review of placed fields: stepping, filling and progress. */
@Injectable()
export class SigningService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  readonly currentField = signal<string | null>(null);

  stepField(dir: StepDirection) {
    const v = this.session.view;
    if (!v) return;
    const list = this.signingList();
    if (!list.length) return;
    const i = list.findIndex((f) => f.id === this.currentField());
    const next = list.find((f, n) => n > i && dir === StepDirection.Forward && f.required && !isFilled(f)) ?? list[(i + dir + list.length) % list.length];
    this.currentField.set(next.id);
    v.revealField(next);
    if (this.session.mode() === EditorMode.Sign) this.openFill(next.id);
  }

  private signingList(): SignatureField[] {
    const s = this.session.view?.store;
    if (!s) return [];
    if (this.session.mode() === EditorMode.Sign) return s.ordered().filter((f) => f.signerId === s.activeSigner && !f.readOnly);
    if (this.session.mode() === EditorMode.Review) return s.ordered().filter((f) => f.required && !isFilled(f));
    return s.ordered();
  }

  setSigner(id: string) {
    const view = this.session.view;
    if (!view) return;
    view.store.activeSigner = id;
    view.setMode(this.session.mode());
    this.session.fieldTick.update((n) => n + 1);
  }

  /** Reads `fieldTick` so templates re-read the store after field changes. */
  progress(): { done: number; total: number } {
    this.session.fieldTick();
    const required = this.session.view?.store.progress() ?? [];
    return { done: required.filter(isFilled).length, total: required.length };
  }

  finish() {
    const p = this.progress();
    if (p.done < p.total) {
      this.feedback.info('WORD_EDITOR_MSG_FIELDS_LEFT', { n: p.total - p.done });
      this.stepField(StepDirection.Forward);
    } else this.feedback.success('WORD_EDITOR_MSG_SIGNING_DONE');
  }

  /** Checkboxes and codes fill at once; every other field opens the fill dialog. */
  openFill(id: string) {
    const s = this.session.view?.store;
    const f = s?.fields.find((x) => x.id === id);
    if (!f || !s) return;
    if (f.type === 'Checkbox') {
      s.setValue(id, f.value === true ? null : true);
      return;
    }
    if (f.type === 'Barcode' || f.type === 'QrCode') {
      s.setValue(id, f.id.slice(0, CODE_LENGTH).toUpperCase());
      return;
    }
    this.session.filling.set(f);
  }

  fillDone(value: SignatureField['value']) {
    const f = this.session.filling();
    this.session.filling.set(null);
    if (f) this.session.view?.store.setValue(f.id, value);
    this.session.focus();
  }
}

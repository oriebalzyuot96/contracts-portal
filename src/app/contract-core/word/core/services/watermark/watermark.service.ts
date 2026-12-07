import { inject, Injectable, signal } from '@angular/core';
import type { PictureWatermark, TextWatermark } from '../../../engine/watermark';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import type { WatermarkRequest } from './models/watermark.model';

const POINTS_PER_PIXEL = 0.75;
/** The size a picture is taken to have when the browser cannot measure it. */
const FALLBACK_POINTS = 300;

/** Word's Design > Watermark: text or a picture behind every page, kept in the section headers. */
@Injectable()
export class WatermarkService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  readonly request = signal<WatermarkRequest | null>(null);

  show(): void {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly() || this.session.untracked()) return;
    const spec = ed.watermarkSpec();
    this.request.set({ text: spec?.kind === 'text' ? spec.text : '', exists: spec !== null, spec });
  }

  close(): void {
    this.request.set(null);
    this.session.focus();
  }

  apply(text: string, color: string): void {
    const value = text.trim();
    this.session.run(e => e.setWatermark(value || null, color));
    this.close();
  }

  applyText(spec: TextWatermark): void {
    const text = spec.text.trim();
    this.session.run(e => e.setTextWatermark(text ? { ...spec, text } : null));
    this.close();
  }

  /** Puts the picture behind every page; the size it is drawn at comes from its own pixels. */
  async applyPicture(file: Blob, name: string, options: Pick<PictureWatermark, 'scale' | 'washout'>): Promise<void> {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly()) return;
    const { widthPt, heightPt } = await pictureSize(file);
    try {
      await ed.setPictureWatermark({ kind: 'picture', widthPt, heightPt, ...options }, file, name);
      this.close();
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_IMAGE');
    }
  }

  remove(): void {
    this.session.run(e => e.setWatermark(null));
    this.close();
  }
}

async function pictureSize(file: Blob): Promise<{ widthPt: number; heightPt: number }> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { widthPt: bitmap.width * POINTS_PER_PIXEL, heightPt: bitmap.height * POINTS_PER_PIXEL };
    bitmap.close();
    return size;
  } catch {
    return { widthPt: FALLBACK_POINTS, heightPt: FALLBACK_POINTS };
  }
}

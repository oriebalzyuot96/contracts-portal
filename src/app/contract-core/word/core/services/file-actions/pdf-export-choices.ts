import { signal } from '@angular/core';
import {
  ImageQuality,
  PdfComments,
} from '../../../engine/pdf-text-export/pdf-text-export.enum';
import type {
  PdfProtection,
  PdfWatermark,
} from '../../../engine/pdf-text-export/pdf-text-export.types';
import { WatermarkTone } from './enums/watermark-tone.enum';

const TONES: Record<WatermarkTone, string> = {
  [WatermarkTone.Grey]: '#808080',
  [WatermarkTone.Red]: '#c0392b',
  [WatermarkTone.Blue]: '#2e5aac',
};

const WATERMARK_OPACITY = 0.3;

/** What the PDF export dialog asks for beyond the pages: comments, tags, pictures, watermark and passwords. */
export class PdfExportChoices {
  readonly tagged = signal(true);
  readonly quality = signal(ImageQuality.High);
  readonly comments = signal(PdfComments.None);
  readonly watermark = signal('');
  readonly watermarkDiagonal = signal(true);
  readonly watermarkTone = signal(WatermarkTone.Grey);
  readonly openPassword = signal('');
  readonly permissionsPassword = signal('');
  readonly allowPrint = signal(true);
  readonly allowCopy = signal(true);
  readonly allowModify = signal(true);
  readonly allowAnnotate = signal(true);

  /** Passwords and the watermark are for one export only. */
  reset(): void {
    this.watermark.set('');
    this.openPassword.set('');
    this.permissionsPassword.set('');
    this.comments.set(PdfComments.None);
  }

  watermarkOptions(): PdfWatermark | null {
    const text = this.watermark().trim();
    if (!text) return null;
    return {
      text,
      color: TONES[this.watermarkTone()],
      opacity: WATERMARK_OPACITY,
      diagonal: this.watermarkDiagonal(),
    };
  }

  protection(): PdfProtection {
    return {
      openPassword: this.openPassword(),
      permissionsPassword: this.permissionsPassword(),
      allowPrint: this.allowPrint(),
      allowCopy: this.allowCopy(),
      allowModify: this.allowModify(),
      allowAnnotate: this.allowAnnotate(),
    };
  }
}

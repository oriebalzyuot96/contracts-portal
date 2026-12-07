import { isRtlLanguage } from '../editor-port/event-loop.util';

/** Letters of the Arabic and Hebrew blocks, including Arabic presentation forms. */
const RTL_LETTERS = /[֐-׿؀-ۿݐ-ݿࢠ-ࣿיִ-﷿ﹰ-﻿]/g;
const LTR_LETTERS = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/g;

/**
 * Whether text reads right to left, judged by which letters it has more of; null when it has
 * neither (an empty or scanned page).
 */
export function textReadsRightToLeft(text: string): boolean | null {
  const rtl = text.match(RTL_LETTERS)?.length ?? 0;
  const ltr = text.match(LTR_LETTERS)?.length ?? 0;
  if (!rtl && !ltr) return null;
  return rtl > ltr;
}

/**
 * Whether a document reads right to left: its declared language when it has one, otherwise the
 * script of its text; null when neither says.
 */
export function documentReadsRightToLeft(
  language: string | null | undefined,
  sampleText: string
): boolean | null {
  const declared = language?.trim();
  if (declared) return isRtlLanguage(declared);
  return textReadsRightToLeft(sampleText);
}

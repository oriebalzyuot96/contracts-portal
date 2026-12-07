import type { ReadingLang, VoiceLike } from '../../../../engine/read-aloud-text';

/** The parts of SpeechSynthesisUtterance the editor sets. */
export interface UtteranceLike {
  text: string;
  lang: string;
  rate: number;
  voice: VoiceLike | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  /** Fired as each word starts, where the voice reports it; many Arabic voices never do. */
  onboundary?: ((e: { name?: string; charIndex: number; charLength?: number }) => void) | null;
}

/** The parts of the browser's speechSynthesis the editor uses, plus a way to make an utterance. */
export interface SpeechApi {
  speak(u: UtteranceLike): void;
  cancel(): void;
  pause(): void;
  resume(): void;
  getVoices(): VoiceLike[];
  utterance(text: string): UtteranceLike;
}

export interface ReadItem {
  /** The paragraph read, or null for text that is not on the page (a comment). */
  pid: number | null;
  from: number;
  to: number;
  lang: ReadingLang;
  chunks: string[];
  /** Where each chunk starts in the paragraph, from `from`. */
  offsets: number[];
}

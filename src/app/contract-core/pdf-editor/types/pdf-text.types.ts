import type { PageTextLine } from '../models/text-edit-page-text-line.model';

export interface SpeechResultLike {
  readonly isFinal: boolean;
  readonly 0: { readonly transcript: string };
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<SpeechResultLike> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

export type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

export interface DocumentStats {
  readonly pages: number;
  readonly words: number;
  readonly characters: number;
  readonly charactersNoSpaces: number;
  readonly lines: number;
}

/** One change a find and replace makes: a line of the page opened with new text, or matches inside a box. */
export type ReplaceEdit =
  | { readonly kind: 'line'; readonly page: number; readonly line: PageTextLine; readonly text: string }
  | {
      readonly kind: 'box';
      readonly id: string;
      readonly ranges: readonly { readonly start: number; readonly end: number }[];
      readonly replacement: string;
    };

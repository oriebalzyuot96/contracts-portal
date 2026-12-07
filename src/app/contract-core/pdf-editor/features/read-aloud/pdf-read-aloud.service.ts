import { Dialog, DialogRef } from '@angular/cdk/dialog';
import { GlobalPositionStrategy } from '@angular/cdk/overlay';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { ReaderTextItem, readerParagraphs } from '../reader-view/reader-view.util';
import {
  TextLayerSegment,
  offsetNearPoint,
  rangeRects,
  readTextLayer,
} from './page-text-layer.util';
import {
  READ_ALOUD_RATES,
  ReadAloudLanguage,
  ReadAloudPiece,
  detectLanguage,
  isVisualOrder,
  pieceIndexAt,
  speechTag,
  splitIntoPieces,
  spokenText,
  toLogicalOrder,
  wordAt,
} from './read-aloud.util';
import {
  VoiceHelpData,
  VoiceHelpDialogComponent,
  VoiceHelpResult,
} from './voice-help-dialog.component';
import {
  VoiceHelpReason,
  detectPlatform,
  namedVoiceFor,
  voiceForLanguage,
  waitForVoices,
} from './voice-help.util';

export type ReadAloudState = 'idle' | 'loading' | 'playing' | 'paused';

interface PageReading {
  pageIndex: number;
  element: HTMLElement;
  text: string;
  segments: TextLayerSegment[];
  pieces: ReadAloudPiece[];
}

const LAYER_CLASS = 'pdf-read-aloud-layer';
const TEXT_LAYER_WAIT_MS = 5000;
/** Space kept between the spoken word and the edge of the view when the view follows it. */
const FOLLOW_MARGIN = 96;
const VOICE_HELP_SEEN_KEY = 'dc-read-aloud-voice-help-seen';
const PHONE_QUERY = '(max-width: 767.98px)';

/**
 * Reads the shown PDF aloud with the browser's own speech (no outside service), a sentence at a
 * time, page after page, marking the sentence and the word being spoken on the page. A tap on
 * the page text while the reader is open starts reading from there.
 */
@Injectable()
export class PdfReadAloudService {
  private readonly engine = inject(PdfEngine);
  private readonly translate = inject(TranslateService);
  private readonly dialog = inject(Dialog);

  readonly supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  readonly open = signal(false);
  readonly state = signal<ReadAloudState>('idle');
  readonly rate = signal(1);
  readonly pageIndex = signal(0);
  /** The page has no text to read (a scanned page, or a picture). */
  readonly pageWithoutText = signal(false);
  /** The device has no voice for this language; the browser's default voice is used. */
  readonly missingVoice = signal<ReadAloudLanguage | null>(null);
  /** The reader closed the missing-voice notice; it stays closed until reading is opened again. */
  readonly voiceNoticeClosed = signal(false);
  /** Opens the reader view ("Read as text"), when the editor offers it. */
  readerViewOpener: (() => void) | null = null;

  private reading: PageReading | null = null;
  private pieceIndex = 0;
  /** Bumped on every start and stop, so events of an utterance that was replaced are ignored. */
  private run = 0;
  private layer: HTMLElement | null = null;
  private voices: SpeechSynthesisVoice[] = [];
  /** A voice picked in the voice help when the device has none tagged for the language. */
  private readonly chosenVoices: Partial<Record<ReadAloudLanguage, SpeechSynthesisVoice>> = {};
  private readonly helpSeenHere = new Set<ReadAloudLanguage>();
  private helpRef: DialogRef<VoiceHelpResult, VoiceHelpDialogComponent> | null = null;

  private readonly onVoicesChanged = (): void => {
    this.voices = speechSynthesis.getVoices();
  };
  private readonly onPageTap = (event: MouseEvent): void => this.readFromTap(event);
  /** Escape stops reading from anywhere, unless a menu or dialog is open to take it first. */
  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (document.querySelector('.cdk-overlay-pane, [aria-modal=true]')) return;
    this.close();
  };

  constructor() {
    if (!this.supported) return;
    this.voices = speechSynthesis.getVoices();
    speechSynthesis.addEventListener('voiceschanged', this.onVoicesChanged);
    inject(DestroyRef).onDestroy(() => {
      this.helpRef?.close();
      this.close();
      speechSynthesis.removeEventListener('voiceschanged', this.onVoicesChanged);
    });
  }

  toggle(): void {
    if (this.open()) this.close();
    else this.show();
  }

  show(): void {
    if (!this.supported) {
      this.openVoiceHelp('unsupported', this.uiLanguage());
      return;
    }
    if (this.open()) return;
    this.open.set(true);
    document.addEventListener('click', this.onPageTap, true);
    document.addEventListener('keydown', this.onKey);
    this.voiceNoticeClosed.set(false);
    void this.play();
  }

  close(): void {
    this.stop();
    this.open.set(false);
    document.removeEventListener('click', this.onPageTap, true);
    document.removeEventListener('keydown', this.onKey);
  }

  async play(): Promise<void> {
    if (this.state() === 'paused') {
      speechSynthesis.resume();
      this.state.set('playing');
      return;
    }
    await this.readPage(this.engine.currentPage(), 0);
  }

  pause(): void {
    if (this.state() !== 'playing') return;
    speechSynthesis.pause();
    this.state.set('paused');
  }

  stop(): void {
    this.run++;
    if (this.supported) speechSynthesis.cancel();
    this.state.set('idle');
    this.clearMarks();
  }

  next(): void {
    if (!this.reading) return;
    if (this.pieceIndex + 1 < this.reading.pieces.length) this.speakPiece(this.pieceIndex + 1);
    else void this.readPage(this.reading.pageIndex + 1, 0);
  }

  previous(): void {
    if (!this.reading) return;
    if (this.pieceIndex > 0) this.speakPiece(this.pieceIndex - 1);
    else if (this.reading.pageIndex > 0) void this.readPage(this.reading.pageIndex - 1, -1);
  }

  setRate(rate: number): void {
    if (!READ_ALOUD_RATES.includes(rate)) return;
    this.rate.set(rate);
    if (this.reading && this.state() !== 'idle') this.speakPiece(this.pieceIndex);
  }

  /** Starts reading at a page, from the piece holding `offset` (-1 = its last piece). */
  async readPage(pageIndex: number, offset: number): Promise<void> {
    if (!this.supported) return;
    const pages = this.engine.pagesCount();
    if (pageIndex < 0 || pageIndex >= pages) {
      this.stop();
      return;
    }
    const run = ++this.run;
    speechSynthesis.cancel();
    this.clearMarks();
    this.state.set('loading');
    this.pageIndex.set(pageIndex);
    const element = await this.pageWithText(pageIndex);
    if (run !== this.run) return;
    const shown = element ? readTextLayer(element) : { text: '', segments: [] };
    const { text, segments } = isVisualOrder(shown.text)
      ? await this.readingOrderText(pageIndex)
      : shown;
    if (run !== this.run) return;
    const fallback = this.uiLanguage();
    const pieces = splitIntoPieces(text, fallback);
    this.pageWithoutText.set(pieces.length === 0);
    if (!element || pieces.length === 0) {
      this.reading = null;
      this.state.set('idle');
      return;
    }
    const main = detectLanguage(text, fallback);
    const languages = [main, ...pieces.map(piece => piece.language).filter(l => l !== main)];
    for (const language of new Set(languages)) {
      const ready = await this.voiceReady(language);
      if (run !== this.run) return;
      if (!ready) {
        this.reading = null;
        this.state.set('idle');
        return;
      }
    }
    this.reading = { pageIndex, element, text, segments, pieces };
    const index = offset < 0 ? pieces.length - 1 : pieceIndexAt(pieces, offset);
    this.speakPiece(index, offset > 0 ? offset : undefined);
  }

  private speakPiece(index: number, from?: number): void {
    const reading = this.reading;
    if (!reading) return;
    const run = ++this.run;
    speechSynthesis.cancel();
    this.pieceIndex = index;
    const piece = reading.pieces[index];
    const start =
      from != null ? Math.max(piece.start, wordAt(reading.text, from).start) : piece.start;
    const spoken = reading.text.slice(start, piece.end);
    // Text stored in drawn order is spoken in reading order; its words cannot be traced back to
    // the page one by one, so only its sentence is marked.
    const drawnOrder = isVisualOrder(spoken);
    const utterance = new SpeechSynthesisUtterance(
      spokenText(drawnOrder ? toLogicalOrder(spoken) : spoken)
    );
    utterance.lang = speechTag(piece.language);
    utterance.rate = this.rate();
    const voice = this.voiceFor(piece.language);
    utterance.voice = voice;
    this.missingVoice.set(voice ? null : piece.language);

    utterance.onstart = () => {
      if (run !== this.run) return;
      this.state.set('playing');
      this.mark(
        piece.start,
        piece.end,
        drawnOrder ? { start, end: start } : wordAt(reading.text, start)
      );
    };
    utterance.onboundary = event => {
      if (run !== this.run || event.name !== 'word' || drawnOrder) return;
      const at = start + event.charIndex;
      const word =
        event.charLength > 0 ? { start: at, end: at + event.charLength } : wordAt(reading.text, at);
      this.mark(piece.start, piece.end, word);
    };
    utterance.onend = () => {
      if (run !== this.run) return;
      this.next();
    };
    utterance.onerror = event => {
      if (run !== this.run || event.error === 'interrupted' || event.error === 'canceled') return;
      this.stop();
    };
    speechSynthesis.speak(utterance);
  }

  /**
   * The page's text in reading order, for files that store Arabic in drawn order. It cannot be
   * traced back to the text layer, so nothing is marked on the page while it is read.
   */
  private async readingOrderText(
    pageIndex: number
  ): Promise<{ text: string; segments: TextLayerSegment[] }> {
    const items = (await this.engine.pageText(pageIndex)) as unknown as ReaderTextItem[];
    return { text: readerParagraphs(items).join('\n'), segments: [] };
  }

  private voiceFor(language: ReadAloudLanguage): SpeechSynthesisVoice | null {
    return this.chosenVoices[language] ?? voiceForLanguage(this.voices, language);
  }

  private uiLanguage(): ReadAloudLanguage {
    return this.translate.currentLang === 'ar' ? 'ar' : 'en';
  }

  /**
   * Whether reading can start in this language. Without a voice for it the voice help opens once
   * a session; after it is closed, reading goes on with the browser's default voice.
   */
  private async voiceReady(language: ReadAloudLanguage): Promise<boolean> {
    if (!this.voices.length) this.voices = await waitForVoices(speechSynthesis);
    if (this.voiceFor(language) || this.helpSeen(language)) return true;
    this.missingVoice.set(language);
    this.openVoiceHelp(this.voices.length ? 'missing' : 'no-voices', language);
    return false;
  }

  /** Opens the steps to add a voice for the language. */
  openVoiceHelp(
    reason: VoiceHelpReason,
    language = this.missingVoice() ?? this.uiLanguage()
  ): void {
    if (this.helpRef) return;
    const sheet = window.matchMedia?.(PHONE_QUERY).matches ?? false;
    const data: VoiceHelpData = {
      reason,
      language,
      platform: detectPlatform(navigator as Navigator & { userAgentData?: { platform?: string } }),
      alternativeVoice:
        reason === 'missing' ? (namedVoiceFor(this.voices, language)?.name ?? null) : null,
      readerView: !!this.readerViewOpener,
      sheet,
      recheck: async () => {
        if (!this.supported) return false;
        this.voices = await waitForVoices(speechSynthesis, 1200);
        return !!voiceForLanguage(this.voices, language);
      },
    };
    const ref = this.dialog.open<VoiceHelpResult, VoiceHelpData, VoiceHelpDialogComponent>(
      VoiceHelpDialogComponent,
      {
        data,
        role: 'dialog',
        ariaModal: true,
        ariaLabelledBy: 'voice-help-title',
        ariaDescribedBy: 'voice-help-lead',
        autoFocus: 'dialog',
        restoreFocus: true,
        hasBackdrop: true,
        direction: this.uiLanguage() === 'ar' ? 'rtl' : 'ltr',
        width: sheet ? '100%' : 'min(560px, calc(100vw - 32px))',
        maxWidth: '100vw',
        panelClass: ['dc-voice-help-pane', ...(sheet ? ['dc-voice-help-pane--sheet'] : [])],
        positionStrategy: sheet
          ? new GlobalPositionStrategy().bottom('0').centerHorizontally()
          : new GlobalPositionStrategy().centerHorizontally().centerVertically(),
      }
    );
    this.helpRef = ref;
    ref.closed.subscribe(result => {
      this.helpRef = null;
      this.afterVoiceHelp(result, reason, language);
    });
  }

  private afterVoiceHelp(
    result: VoiceHelpResult | undefined,
    reason: VoiceHelpReason,
    language: ReadAloudLanguage
  ): void {
    if (result === 'reader-view') {
      this.close();
      this.readerViewOpener?.();
      return;
    }
    if (reason === 'unsupported') return;
    if (result === 'alternative') {
      const voice = namedVoiceFor(this.voices, language);
      if (voice) this.chosenVoices[language] = voice;
    }
    if (result === 'found' || result === 'alternative') {
      this.missingVoice.set(null);
      if (this.open()) void this.readPage(this.pageIndex(), 0);
      return;
    }
    this.rememberHelpSeen(language);
  }

  private helpSeen(language: ReadAloudLanguage): boolean {
    if (this.helpSeenHere.has(language)) return true;
    try {
      return (sessionStorage.getItem(VOICE_HELP_SEEN_KEY) ?? '').split(',').includes(language);
    } catch {
      return false;
    }
  }

  private rememberHelpSeen(language: ReadAloudLanguage): void {
    this.helpSeenHere.add(language);
    try {
      const seen = new Set((sessionStorage.getItem(VOICE_HELP_SEEN_KEY) ?? '').split(','));
      seen.add(language);
      sessionStorage.setItem(VOICE_HELP_SEEN_KEY, [...seen].filter(Boolean).join(','));
    } catch {
      // Storage can be blocked; the set above still holds it while the page is open.
    }
  }

  /** Brings the page into view and waits until pdf.js has laid out its text. */
  private async pageWithText(pageIndex: number): Promise<HTMLElement | null> {
    if (!this.engine.visiblePages().includes(pageIndex)) this.engine.goToPage(pageIndex);
    const until = performance.now() + TEXT_LAYER_WAIT_MS;
    while (performance.now() < until) {
      const element = this.engine.pageElement(pageIndex);
      if (element?.querySelector('.textLayer .endOfContent')) return element;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return this.engine.pageElement(pageIndex);
  }

  private mark(
    sentenceStart: number,
    sentenceEnd: number,
    word: { start: number; end: number }
  ): void {
    const reading = this.reading;
    if (!reading) return;
    const layer = this.layerOn(reading.element);
    const page = reading.element.getBoundingClientRect();
    const scale = reading.element.offsetWidth ? page.width / reading.element.offsetWidth : 1;
    const boxes = (rects: DOMRect[], className: string) =>
      rects.map(rect => {
        const box = document.createElement('span');
        box.className = className;
        box.style.left = `${(rect.left - page.left) / scale}px`;
        box.style.top = `${(rect.top - page.top) / scale}px`;
        box.style.width = `${rect.width / scale}px`;
        box.style.height = `${rect.height / scale}px`;
        return box;
      });
    const wordRects =
      word.end > word.start ? rangeRects(reading.segments, word.start, word.end) : [];
    const sentenceRects = rangeRects(reading.segments, sentenceStart, sentenceEnd);
    layer.replaceChildren(
      ...boxes(sentenceRects, `${LAYER_CLASS}__sentence`),
      ...boxes(wordRects, `${LAYER_CLASS}__word`)
    );
    this.follow(wordRects[0] ?? sentenceRects[0]);
  }

  private follow(rect: DOMRect | undefined): void {
    const view = this.engine.scrollBox();
    if (!rect || !view) return;
    if (rect.top < view.top + FOLLOW_MARGIN / 2) {
      this.engine.scrollByPixels(rect.top - view.top - FOLLOW_MARGIN);
    } else if (rect.bottom > view.bottom - FOLLOW_MARGIN) {
      this.engine.scrollByPixels(rect.bottom - view.bottom + FOLLOW_MARGIN);
    }
  }

  private layerOn(page: HTMLElement): HTMLElement {
    if (this.layer?.parentElement !== page) {
      this.layer?.remove();
      this.layer = document.createElement('div');
      this.layer.className = LAYER_CLASS;
      this.layer.setAttribute('aria-hidden', 'true');
      page.append(this.layer);
    }
    return this.layer;
  }

  private clearMarks(): void {
    this.layer?.remove();
    this.layer = null;
  }

  private readFromTap(event: MouseEvent): void {
    const target = event.target as Element | null;
    if (
      !target ||
      target.closest('dc-pdf-field-view, .annotationLayer a, button, input, textarea')
    ) {
      return;
    }
    const page = target.closest<HTMLElement>('.pdfViewer .page');
    const pageNumber = Number(page?.dataset['pageNumber']);
    if (!page || !pageNumber) return;
    const { segments } = readTextLayer(page);
    const offset = offsetNearPoint(segments, event.clientX, event.clientY);
    if (offset == null) return;
    void this.readPage(pageNumber - 1, offset);
  }
}

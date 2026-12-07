import {
  DestroyRef,
  effect,
  inject,
  Injectable,
  InjectionToken,
  signal,
  untracked,
} from '@angular/core';
import { DictationChoice, DictationLang, spokenPieces } from '../../../engine/dictation-text';
import { Cue } from '../../enums/cue.enum';
import { StorageKey } from '../../enums/storage-key.enum';
import { TranslationKey } from '../../i18n/translation-key';
import { Cancel, scheduleAfter } from '../../utils/schedule.util';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { SoundService } from '../sound/sound.service';
import { ReadAloudService } from '../read-aloud/read-aloud.service';
import { StorageService } from '../storage/storage.service';
import { DictationEditsService } from './dictation-edits.service';
import { MicLevelService } from './mic-level.service';
import { VoiceActionsService } from './voice-actions.service';
import { VoiceDictionaryService } from './voice-dictionary.service';
import { Recognizer } from './models/dictation.model';
import { SILENCE_CHOICES } from './constants/dictation.constants';
import { SilenceSeconds } from './types/dictation.types';

/** Makes a recognizer, or null where the browser has no speech recognition (Firefox). */
export const RECOGNIZER_FACTORY = new InjectionToken<() => Recognizer | null>(
  'dictation recognizer',
  {
    providedIn: 'root',
    factory: () => () => {
      const w = globalThis as unknown as {
        SpeechRecognition?: new () => Recognizer;
        webkitSpeechRecognition?: new () => Recognizer;
      };
      const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
      return Ctor ? new Ctor() : null;
    },
  }
);

/** Errors that end dictation, with what the user is told; others (silence, a stop) are routine. */
const FATAL: Record<string, TranslationKey> = {
  'not-allowed': 'WORD_EDITOR_DICTATE_ERR_MIC',
  'service-not-allowed': 'WORD_EDITOR_DICTATE_ERR_MIC',
  'audio-capture': 'WORD_EDITOR_DICTATE_ERR_NO_MIC',
  network: 'WORD_EDITOR_DICTATE_ERR_NETWORK',
  'language-not-supported': 'WORD_EDITOR_DICTATE_ERR_LANG',
};
/** The browser ends recognition after a pause; it restarts, but not in a tight loop if starting keeps failing. */
const MAX_QUICK_RESTARTS = 3;
const QUICK_MS = 1500;

/** The silence limit until the person picks one. */
const DEFAULT_SILENCE: SilenceSeconds = 30;

/**
 * Word's Dictate: speech in Arabic or English typed at the caret. Words still being heard show
 * in the banner, not the document; each finished phrase goes in as one undo step, with spoken
 * punctuation, "new line" / "new paragraph", spoken numbers and voice commands applied.
 * Recognition is done by the browser's own speech service (online in Chrome and Edge), which the
 * banner says.
 */
@Injectable()
export class DictationService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly sound = inject(SoundService);
  private readonly storage = inject(StorageService);
  private readonly make = inject(RECOGNIZER_FACTORY);
  private readonly edits = inject(DictationEditsService);
  private readonly mic = inject(MicLevelService);
  private readonly voice = inject(VoiceActionsService);
  private readonly dictionary = inject(VoiceDictionaryService);
  private readonly reader = inject(ReadAloudService);

  /** The browser can recognise speech at all. */
  readonly supported = signal(!!this.probe());
  readonly listening = signal(false);
  readonly lang = signal<DictationLang>(
    this.storage.readText(StorageKey.DictationLang) === 'en-US' ? 'en-US' : 'ar-SA'
  );
  /** Arabic and English together: saying the other language's name switches without stopping. */
  readonly mixed = signal(this.storage.readText(StorageKey.DictationLang) === 'mixed');
  /** Words heard but not final yet, shown live in the banner. */
  readonly interim = signal('');
  /** Only spoken punctuation and breaks apply; command words are typed as words. */
  readonly punctuationOnly = signal(false);
  readonly silenceSeconds = signal<SilenceSeconds>(this.readSilence());

  private rec: Recognizer | null = null;
  private wanted = false;
  private starts: number[] = [];
  private silence: Cancel | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
    // A mode that no longer allows typing (view, approval) ends dictation.
    effect(() => {
      if (!this.session.canEdit()) untracked(() => this.stop());
    });
  }

  /** The choice shown in the language menu. */
  choice(): DictationChoice {
    return this.mixed() ? 'mixed' : this.lang();
  }

  toggle(choice?: DictationChoice): boolean {
    if (this.listening() && (!choice || choice === this.choice())) this.stop();
    else this.start(choice);
    return true;
  }

  start(choice: DictationChoice = this.choice()) {
    if (!this.session.editor || this.session.refuseReadOnly()) return;
    if (!this.supported()) return this.feedback.info('WORD_EDITOR_DICTATE_UNSUPPORTED');
    if (choice !== this.choice()) {
      this.mixed.set(choice === 'mixed');
      if (choice !== 'mixed') this.lang.set(choice);
      this.storage.writeText(StorageKey.DictationLang, choice);
    }
    this.stopRecognizer();
    this.wanted = true;
    this.starts = [];
    this.listening.set(true);
    this.sound.play(Cue.ListenStart);
    this.begin();
    if (this.wanted) {
      this.armSilence();
      void this.mic.start();
    }
  }

  /** Switches the language being heard and keeps dictating (the banner button, or a spoken switch in mixed mode). */
  switchTo(lang: DictationLang) {
    if (lang === this.lang()) return;
    this.lang.set(lang);
    if (!this.mixed()) this.storage.writeText(StorageKey.DictationLang, lang);
    if (!this.wanted) return;
    this.stopRecognizer();
    this.interim.set('');
    this.starts = [];
    this.begin();
  }

  stop() {
    if (!this.wanted && !this.listening()) return;
    this.end();
    this.sound.play(Cue.ListenStop);
  }

  setSilence(seconds: SilenceSeconds) {
    this.silenceSeconds.set(seconds);
    this.storage.writeText(StorageKey.DictationSilence, String(seconds));
    if (this.wanted) this.armSilence();
  }

  undoPhrase() {
    this.edits.undoPhrase();
  }

  private readSilence(): SilenceSeconds {
    const saved = Number(this.storage.readText(StorageKey.DictationSilence) ?? NaN);
    return SILENCE_CHOICES.find(s => s === saved) ?? DEFAULT_SILENCE;
  }

  /** Restarts the silence countdown; any speech heard, final or not, counts as not silent. */
  private armSilence() {
    this.silence?.();
    this.silence = null;
    const seconds = this.silenceSeconds();
    if (!seconds) return;
    this.silence = scheduleAfter(() => {
      this.stop();
      this.feedback.info('WORD_EDITOR_DICTATE_SILENCE_STOPPED', { n: seconds });
    }, seconds * 1000);
  }

  private probe(): Recognizer | null {
    try {
      return this.make();
    } catch {
      return null;
    }
  }

  private begin() {
    const rec = this.probe();
    if (!rec) return this.fail('WORD_EDITOR_DICTATE_UNSUPPORTED');
    rec.lang = this.lang();
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = e => {
      this.armSilence();
      let heard = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        // A spoken switch restarts recognition in the other language, and "stop dictating" ends it; later results are dropped.
        if (r.isFinal && this.type(r[0].transcript)) return;
        if (!r.isFinal) heard += r[0].transcript;
      }
      this.interim.set(heard.trim());
    };
    rec.onerror = e => {
      const key = FATAL[e.error];
      if (key) this.fail(key);
    };
    rec.onend = () => {
      if (this.rec !== rec) return;
      this.rec = null;
      if (!this.wanted) return;
      const now = Date.now();
      this.starts = [...this.starts.filter(t => now - t < QUICK_MS * MAX_QUICK_RESTARTS), now];
      if (this.starts.length > MAX_QUICK_RESTARTS)
        return this.fail('WORD_EDITOR_DICTATE_ERR_STOPPED');
      this.begin();
    };
    this.rec = rec;
    try {
      rec.start();
    } catch {
      this.fail('WORD_EDITOR_DICTATE_ERR_STOPPED');
    }
  }

  private stopRecognizer() {
    const rec = this.rec;
    this.rec = null;
    if (!rec) return;
    rec.onresult = rec.onerror = rec.onend = null;
    try {
      rec.abort();
    } catch {
      /* already stopped */
    }
  }

  private end() {
    this.wanted = false;
    this.stopRecognizer();
    this.silence?.();
    this.silence = null;
    this.mic.stop();
    this.edits.forget();
    this.voice.forget();
    this.listening.set(false);
    this.interim.set('');
  }

  private fail(key: TranslationKey) {
    this.end();
    this.sound.play(Cue.Error);
    this.feedback.info(key);
  }

  /**
   * One finished phrase: the words typed at the caret, then the command it ends with. True when
   * recognition restarted or stopped, so the rest of this recogniser's results are dropped.
   */
  private type(transcript: string): boolean {
    if (!this.session.editor || !this.session.canEdit()) {
      this.stop();
      return true;
    }
    if (this.dictionary.dialogOpen()) return false;
    const lang = this.lang();
    const said = this.dictionary.apply(transcript);
    if (!this.punctuationOnly() && this.voice.answer(said, lang)) return false;
    const heard = this.punctuationOnly() ? null : this.voice.parse(said, lang);
    // The microphone hears the document being read aloud; while it is, only commands count.
    if (this.reader.status() !== 'idle' && (!heard || heard.before)) return false;
    const pieces = spokenPieces(heard ? heard.before : said, lang, this.mixed());
    this.edits.write(
      pieces.filter(p => !('command' in p) || p.command !== 'switch'),
      lang
    );
    if (heard?.command.action === 'stop') {
      this.stop();
      return true;
    }
    if (heard) this.edits.run(heard.command, lang);
    const turn = pieces.find(
      (p): p is { command: 'switch'; to: DictationLang } => 'command' in p && p.command === 'switch'
    );
    if (!turn) return false;
    this.switchTo(turn.to);
    return true;
  }
}

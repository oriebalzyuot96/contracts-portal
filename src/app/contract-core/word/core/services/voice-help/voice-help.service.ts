import { Dialog } from '@angular/cdk/dialog';
import { GlobalPositionStrategy } from '@angular/cdk/overlay';
import { inject, Injectable } from '@angular/core';
import {
  VoiceHelpData,
  VoiceHelpDialogComponent,
  VoiceHelpResult,
} from '../../../../pdf-editor/features/read-aloud/voice-help-dialog.component';
import { ReadAloudLanguage } from '../../../../pdf-editor/features/read-aloud/read-aloud.util';
import {
  detectPlatform,
  namedVoiceFor,
  voiceForLanguage,
  waitForVoices,
} from '../../../../pdf-editor/features/read-aloud/voice-help.util';
import { ReadingLang } from '../../../engine/read-aloud-text';
import { EditorFeaturesService } from '../editor-features/editor-features.service';
import { BookReaderService } from '../book-reader/book-reader.service';
import { SPEECH_API } from '../read-aloud/read-aloud.service';
import type { ReadItem } from '../read-aloud/models/read-aloud.model';
import { VOICE_HELP_PHONE_QUERY } from './voice-help.constants';

type VoiceWindow = Window & { speechSynthesis?: SpeechSynthesis };

interface DeviceVoice {
  lang: string;
  name: string;
  localService: boolean;
}

const deviceVoices = (voices: readonly { lang: string; name: string; localService?: boolean }[]): DeviceVoice[] =>
  voices.map(v => ({ lang: v.lang, name: v.name, localService: !!v.localService }));

/**
 * The steps to add a missing voice. They open the first time Read Aloud meets a language the
 * device has no voice for in a session; after they are closed, reading goes on with the default.
 */
@Injectable()
export class VoiceHelpService {
  private readonly dialog = inject(Dialog);
  private readonly speech = inject(SPEECH_API);
  private readonly features = inject(EditorFeaturesService);
  private readonly book = inject(BookReaderService);
  private readonly seen = new Set<ReadAloudLanguage>();
  private open = false;

  /** Whether the help can open at all: the environment offers it and the browser can speak. */
  readonly enabled = () => this.features.voiceHelp() && !!this.speech;

  /**
   * Whether reading can start at once; false while the help is on screen, which ends in reading
   * too. The answer is immediate when the device's voices are already listed.
   */
  check(items: readonly ReadItem[], start: () => void): boolean | Promise<boolean> {
    if (!this.enabled() || this.open) return true;
    const listed = this.listedVoices();
    if (listed.length || !this.synth()) return this.decide(listed, items, start);
    return this.voices().then(voices => this.decide(voices, items, start));
  }

  private decide(voices: readonly DeviceVoice[], items: readonly ReadItem[], start: () => void): boolean {
    const language = this.firstLanguageToHelp(voices, items);
    if (!language) return true;
    this.seen.add(language.language);
    this.show(language.language, language.reason, start);
    return false;
  }

  private synth(): SpeechSynthesis | undefined {
    return (globalThis as unknown as VoiceWindow).speechSynthesis;
  }

  private listedVoices(): DeviceVoice[] {
    return deviceVoices(this.synth()?.getVoices() ?? this.speech?.getVoices() ?? []);
  }

  private firstLanguageToHelp(
    voices: readonly DeviceVoice[],
    items: readonly ReadItem[]
  ): { language: ReadAloudLanguage; reason: 'missing' | 'no-voices' } | null {
    for (const item of items) {
      const language: ReadAloudLanguage = item.lang === ReadingLang.ArSA ? 'ar' : 'en';
      if (this.seen.has(language) || voiceForLanguage(voices, language)) continue;
      return { language, reason: voices.length ? 'missing' : 'no-voices' };
    }
    return null;
  }

  private async voices(): Promise<DeviceVoice[]> {
    const synth = this.synth();
    return deviceVoices(synth ? await waitForVoices(synth) : (this.speech?.getVoices() ?? []));
  }

  private show(language: ReadAloudLanguage, reason: 'missing' | 'no-voices', start: () => void): void {
    const sheet = window.matchMedia?.(VOICE_HELP_PHONE_QUERY).matches ?? false;
    const data: VoiceHelpData = {
      reason,
      language,
      platform: detectPlatform(navigator as Navigator & { userAgentData?: { platform?: string } }),
      alternativeVoice:
        reason === 'missing' ? (namedVoiceFor(deviceVoices(this.speech?.getVoices() ?? []), language)?.name ?? null) : null,
      readerView: this.features.bookReader(),
      sheet,
      recheck: async () => !!voiceForLanguage(await this.voices(), language),
    };
    this.open = true;
    this.dialog
      .open<VoiceHelpResult, VoiceHelpData, VoiceHelpDialogComponent>(VoiceHelpDialogComponent, {
        data,
        role: 'dialog',
        ariaModal: true,
        ariaLabelledBy: 'voice-help-title',
        ariaDescribedBy: 'voice-help-lead',
        autoFocus: 'dialog',
        restoreFocus: true,
        hasBackdrop: true,
        direction: document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr',
        width: sheet ? '100%' : 'min(560px, calc(100vw - 32px))',
        maxWidth: '100vw',
        panelClass: ['dc-voice-help-pane', ...(sheet ? ['dc-voice-help-pane--sheet'] : [])],
        positionStrategy: sheet
          ? new GlobalPositionStrategy().bottom('0').centerHorizontally()
          : new GlobalPositionStrategy().centerHorizontally().centerVertically(),
      })
      .closed.subscribe(result => {
        this.open = false;
        if (result === 'reader-view') this.book.show();
        else start();
      });
  }
}

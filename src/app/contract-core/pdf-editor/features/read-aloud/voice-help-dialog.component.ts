import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChildren,
} from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { InlineSvgComponent } from '@shared/components/ui/inline-svg/inline-svg.component';
import { ReadAloudLanguage } from './read-aloud.util';
import {
  VOICE_EXAMPLES,
  VOICE_PLATFORMS,
  VOICE_PLATFORM_NAMES,
  VOICE_PLATFORM_NOTES,
  VOICE_PLATFORM_STEPS,
  VoiceHelpReason,
  VoicePlatform,
} from './voice-help.util';

export interface VoiceHelpData {
  reason: VoiceHelpReason;
  language: ReadAloudLanguage;
  platform: VoicePlatform;
  /** A voice named for the language but tagged otherwise, offered as a fallback. */
  alternativeVoice: string | null;
  readerView: boolean;
  sheet: boolean;
  /** Reads the device's voices again; true when a voice for the language is there now. */
  recheck: () => Promise<boolean>;
}

export type VoiceHelpResult = 'found' | 'alternative' | 'reader-view';

/** What to do when the device has no voice for the contract's language, step by step per platform. */
@Component({
  selector: 'dc-voice-help-dialog',
  standalone: true,
  imports: [TranslateModule, InlineSvgComponent],
  templateUrl: './voice-help-dialog.component.html',
  styleUrl: './voice-help-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'dc-voice-help',
    '[class.dc-voice-help--modern]': 'modern',
    '[class.dc-voice-help--sheet]': 'data.sheet',
  },
})
export class VoiceHelpDialogComponent {
  protected readonly data = inject<VoiceHelpData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<VoiceHelpResult>>(DialogRef);
  private readonly translate = inject(TranslateService);
  private readonly tabs = viewChildren<ElementRef<HTMLButtonElement>>('tab');

  protected readonly modern = inject(DOCUMENT).body.classList.contains('mra-theme');
  protected readonly names = VOICE_PLATFORM_NAMES;
  protected readonly detected = this.data.platform;
  protected readonly platforms: readonly VoicePlatform[] = [
    this.detected,
    ...VOICE_PLATFORMS.filter(platform => platform !== this.detected),
  ];
  protected readonly platform = signal<VoicePlatform>(this.detected);
  protected readonly checking = signal(false);
  protected readonly stillMissing = signal(false);

  protected readonly titleKey =
    this.data.reason === 'unsupported'
      ? 'MRA_VOICE_HELP_UNSUPPORTED_TITLE'
      : this.data.language === 'ar'
        ? 'MRA_VOICE_HELP_TITLE_AR'
        : 'MRA_VOICE_HELP_TITLE_EN';
  protected readonly leadKey = {
    missing: 'MRA_VOICE_HELP_LEAD',
    'no-voices': 'MRA_VOICE_HELP_LEAD_NO_VOICES',
    unsupported: 'MRA_VOICE_HELP_UNSUPPORTED_LEAD',
  }[this.data.reason];

  protected readonly steps = computed(() => VOICE_PLATFORM_STEPS[this.platform()]);
  protected readonly note = computed(() => VOICE_PLATFORM_NOTES[this.platform()] ?? null);
  protected readonly params = computed(() => {
    const example = VOICE_EXAMPLES[this.data.language];
    return {
      language: this.translate.instant(
        this.data.language === 'ar' ? 'MRA_VOICE_HELP_LANG_AR' : 'MRA_VOICE_HELP_LANG_EN'
      ),
      voice:
        this.platform() === 'windows' ? this.translate.instant(example.windows) : example.apple,
    };
  });

  protected select(platform: VoicePlatform): void {
    this.platform.set(platform);
    this.stillMissing.set(false);
  }

  /** Arrow keys, Home and End move between the platform tabs, following the reading direction. */
  protected onTabKey(event: KeyboardEvent): void {
    const count = this.platforms.length;
    const current = this.platforms.indexOf(this.platform());
    const rtl = getComputedStyle(event.currentTarget as Element).direction === 'rtl';
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key];
    let index: number;
    if (step) index = (current + step + count) % count;
    else if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = count - 1;
    else return;
    event.preventDefault();
    this.select(this.platforms[index]);
    this.tabs()[index]?.nativeElement.focus();
  }

  protected async checkAgain(): Promise<void> {
    if (this.checking()) return;
    this.checking.set(true);
    this.stillMissing.set(false);
    const found = await this.data.recheck();
    this.checking.set(false);
    if (found) this.ref.close('found');
    else this.stillMissing.set(true);
  }

  protected useAlternative(): void {
    this.ref.close('alternative');
  }

  protected useReaderView(): void {
    this.ref.close('reader-view');
  }

  protected close(): void {
    this.ref.close();
  }
}

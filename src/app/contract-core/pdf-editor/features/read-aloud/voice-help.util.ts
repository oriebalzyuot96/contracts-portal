import { ReadAloudLanguage } from './read-aloud.util';

export type VoicePlatform = 'windows' | 'macos' | 'ios' | 'android' | 'chromeos' | 'linux';

/** Why the voice help is shown. */
export type VoiceHelpReason = 'missing' | 'no-voices' | 'unsupported';

export const VOICE_PLATFORMS: readonly VoicePlatform[] = [
  'windows',
  'macos',
  'ios',
  'android',
  'chromeos',
  'linux',
];

/** Product names, the same in every language. */
export const VOICE_PLATFORM_NAMES: Readonly<Record<VoicePlatform, string>> = {
  windows: 'Windows',
  macos: 'macOS',
  ios: 'iPhone / iPad',
  android: 'Android',
  chromeos: 'ChromeOS',
  linux: 'Linux',
};

/** The translation keys of each platform's numbered steps. */
export const VOICE_PLATFORM_STEPS: Readonly<Record<VoicePlatform, readonly string[]>> = {
  windows: [
    'MRA_VOICE_HELP_WIN_1',
    'MRA_VOICE_HELP_WIN_2',
    'MRA_VOICE_HELP_WIN_3',
    'MRA_VOICE_HELP_RESTART',
  ],
  macos: [
    'MRA_VOICE_HELP_MAC_1',
    'MRA_VOICE_HELP_MAC_2',
    'MRA_VOICE_HELP_MAC_3',
    'MRA_VOICE_HELP_RESTART',
  ],
  ios: [
    'MRA_VOICE_HELP_IOS_1',
    'MRA_VOICE_HELP_IOS_2',
    'MRA_VOICE_HELP_IOS_3',
    'MRA_VOICE_HELP_RELOAD',
  ],
  android: [
    'MRA_VOICE_HELP_ANDROID_1',
    'MRA_VOICE_HELP_ANDROID_2',
    'MRA_VOICE_HELP_ANDROID_3',
    'MRA_VOICE_HELP_RELOAD',
  ],
  chromeos: ['MRA_VOICE_HELP_CROS_1', 'MRA_VOICE_HELP_CROS_2', 'MRA_VOICE_HELP_RELOAD'],
  linux: ['MRA_VOICE_HELP_LINUX_1', 'MRA_VOICE_HELP_LINUX_2'],
};

/** A line under the steps, for platforms that have one. */
export const VOICE_PLATFORM_NOTES: Readonly<Partial<Record<VoicePlatform, string>>> = {
  windows: 'MRA_VOICE_HELP_WIN_NOTE',
  android: 'MRA_VOICE_HELP_ANDROID_NOTE',
};

/** An example voice to look for: Apple's built-in voice names, or a translated Windows language. */
export const VOICE_EXAMPLES: Readonly<
  Record<ReadAloudLanguage, Record<'apple' | 'windows', string>>
> = {
  ar: { apple: 'Majed', windows: 'MRA_VOICE_HELP_WIN_VOICE_AR' },
  en: { apple: 'Samantha', windows: 'MRA_VOICE_HELP_WIN_VOICE_EN' },
};

export interface PlatformHints {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  userAgentData?: { platform?: string } | null;
}

/** The reader's operating system, from Client Hints when the browser offers them, else the user agent. */
export function detectPlatform(hints: PlatformHints): VoicePlatform {
  const hinted = (hints.userAgentData?.platform ?? '').toLowerCase().replace(/\s+/g, '');
  if (hinted === 'windows') return 'windows';
  if (hinted === 'android') return 'android';
  if (hinted === 'ios') return 'ios';
  if (hinted === 'chromeos' || hinted === 'chromiumos') return 'chromeos';
  if (hinted === 'linux') return 'linux';
  if (hinted === 'macos') return touchMac(hints) ? 'ios' : 'macos';

  const agent = hints.userAgent;
  if (/android/i.test(agent)) return 'android';
  if (/iphone|ipad|ipod/i.test(agent)) return 'ios';
  if (/\bCrOS\b/.test(agent)) return 'chromeos';
  if (/windows/i.test(agent)) return 'windows';
  if (/macintosh|mac os x/i.test(agent) || /^mac/i.test(hints.platform ?? '')) {
    return touchMac(hints) ? 'ios' : 'macos';
  }
  if (/linux|x11/i.test(agent)) return 'linux';
  return 'windows';
}

/** iPadOS asks for desktop sites with a Mac user agent; only the touch screen tells it apart. */
function touchMac(hints: PlatformHints): boolean {
  return (hints.maxTouchPoints ?? 0) > 1;
}

type VoiceLike = Pick<SpeechSynthesisVoice, 'lang' | 'name' | 'localService'>;

const VOICE_NAME: Readonly<Record<ReadAloudLanguage, RegExp>> = {
  ar: /arabic|عربي|العربية/i,
  en: /english/i,
};

const PREFERRED_TAG: Readonly<Record<ReadAloudLanguage, string>> = { ar: 'ar-sa', en: 'en-us' };

/** The language part of a voice's tag; engines write `ar-SA`, `ar_SA` or `ar`. */
export function voiceLanguage(tag: string): string {
  return tag.trim().toLowerCase().split(/[-_]/)[0];
}

/** The best voice for a language: the preferred region first, voices on the device before online ones. */
export function voiceForLanguage<T extends VoiceLike>(
  voices: readonly T[],
  language: ReadAloudLanguage
): T | null {
  const matching = voices.filter(voice => voiceLanguage(voice.lang) === language);
  const tag = (voice: T) => voice.lang.toLowerCase().replace('_', '-');
  return (
    matching.find(voice => tag(voice) === PREFERRED_TAG[language] && voice.localService) ??
    matching.find(voice => voice.localService) ??
    matching.find(voice => tag(voice) === PREFERRED_TAG[language]) ??
    matching[0] ??
    null
  );
}

/**
 * A voice that is named for the language but tagged otherwise (some engines leave the tag empty
 * or give it the system's own language). Offered only when no tagged voice exists.
 */
export function namedVoiceFor<T extends VoiceLike>(
  voices: readonly T[],
  language: ReadAloudLanguage
): T | null {
  return voices.find(voice => VOICE_NAME[language].test(voice.name)) ?? null;
}

interface VoiceSource {
  getVoices(): SpeechSynthesisVoice[];
  addEventListener(type: 'voiceschanged', listener: () => void): void;
  removeEventListener(type: 'voiceschanged', listener: () => void): void;
}

/**
 * The device's voices. Chrome lists none until `voiceschanged` fires and Safari fills the list
 * late without always firing it, so the list is polled as well, up to `timeoutMs`.
 */
export function waitForVoices(
  source: VoiceSource,
  timeoutMs = 1500,
  pollMs = 150
): Promise<SpeechSynthesisVoice[]> {
  const now = source.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise(resolve => {
    let poll: ReturnType<typeof setInterval> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (): void => {
      clearInterval(poll);
      clearTimeout(timer);
      source.removeEventListener('voiceschanged', check);
      resolve(source.getVoices());
    };
    const check = (): void => {
      if (source.getVoices().length) finish();
    };
    source.addEventListener('voiceschanged', check);
    poll = setInterval(check, pollMs);
    timer = setTimeout(finish, timeoutMs);
  });
}

import { scheduleAfter } from '../../../word/core/utils/schedule.util';

const RTL_LANGUAGES: readonly string[] = ['ar', 'he', 'fa', 'ur'];

/** Resolves on a later turn of the event loop, so input and painting get a chance to run. */
export function yieldToUi(): Promise<void> {
  return new Promise(resolve => scheduleAfter(resolve, 0));
}

/** Whether the language reads right to left. */
export function isRtlLanguage(lang: string): boolean {
  return RTL_LANGUAGES.includes(lang.slice(0, 2).toLowerCase());
}

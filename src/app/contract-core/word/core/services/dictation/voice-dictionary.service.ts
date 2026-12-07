import { computed, inject, Injectable, signal } from '@angular/core';
import {
  applyVoiceDictionary,
  EMPTY_VOICE_DICTIONARY,
  VoiceDictionary,
} from '../../../engine/voice-dictionary';
import { StorageKey } from '../../enums/storage-key.enum';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { StorageService } from '../storage/storage.service';
import type { SavedDictionaries } from './types/voice-dictionary.types';
import { VOICE_DICTIONARY_MAX, VOICE_DICTIONARY_MAX_LENGTH } from './constants/voice-dictionary.constants';

const fits = (s: unknown): s is string =>
  typeof s === 'string' && s.length > 0 && s.length <= VOICE_DICTIONARY_MAX_LENGTH;

function isDictionary(value: unknown): value is VoiceDictionary {
  const d = value as VoiceDictionary;
  return (
    !!d &&
    typeof d === 'object' &&
    Array.isArray(d.corrections) &&
    Array.isArray(d.words) &&
    d.corrections.length <= VOICE_DICTIONARY_MAX &&
    d.words.length <= VOICE_DICTIONARY_MAX &&
    d.corrections.every(c => !!c && fits(c.heard) && fits(c.write)) &&
    d.words.every(fits)
  );
}

function isSaved(value: unknown): value is SavedDictionaries {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value).every(isDictionary)
  );
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The personal dictation dictionary of the user editing (the session's author): "heard → write"
 * corrections and custom words, kept in this browser per user and applied to every finished phrase.
 */
@Injectable()
export class VoiceDictionaryService {
  private readonly session = inject(EditorSessionService);
  private readonly storage = inject(StorageService);
  private readonly saved = signal<SavedDictionaries>(
    this.storage.readJson(StorageKey.VoiceDictionary, {}, isSaved)
  );

  readonly dictionary = computed<VoiceDictionary>(
    () => this.saved()[this.session.author()] ?? EMPTY_VOICE_DICTIONARY
  );
  /** The dictionary dialog is open; phrases heard meanwhile are not typed. */
  readonly dialogOpen = signal(false);

  apply(text: string): string {
    const d = this.dictionary();
    return d.corrections.length || d.words.length ? applyVoiceDictionary(text, d) : text;
  }

  /** Adds or updates a correction; false when it is empty, too long or the list is full. */
  addCorrection(heard: string, write: string): boolean {
    const h = heard.trim();
    const w = write.trim();
    const d = this.dictionary();
    if (!fits(h) || !fits(w)) return false;
    const rest = d.corrections.filter(c => !same(c.heard, h));
    if (rest.length >= VOICE_DICTIONARY_MAX) return false;
    this.save({ ...d, corrections: [...rest, { heard: h, write: w }] });
    return true;
  }

  removeCorrection(heard: string) {
    const d = this.dictionary();
    this.save({ ...d, corrections: d.corrections.filter(c => c.heard !== heard) });
  }

  addWord(word: string): boolean {
    const w = word.trim();
    const d = this.dictionary();
    if (!fits(w)) return false;
    const rest = d.words.filter(x => !same(x, w));
    if (rest.length >= VOICE_DICTIONARY_MAX) return false;
    this.save({ ...d, words: [...rest, w] });
    return true;
  }

  removeWord(word: string) {
    const d = this.dictionary();
    this.save({ ...d, words: d.words.filter(x => x !== word) });
  }

  private save(d: VoiceDictionary) {
    const all = { ...this.saved(), [this.session.author()]: d };
    this.saved.set(all);
    this.storage.writeJson(StorageKey.VoiceDictionary, all);
  }
}

/** In-browser English and Arabic spell check for the Word editor (bundled Hunspell + contract glossaries). */
import { inject, Injectable } from '@angular/core';
import nspell from 'nspell';
import { SPELL_DICT_ASSET_BASE, SPELL_DICT_GLOSSARY, spellDictUrl } from '../../../dictionaries';
import { mergeGlossaryTexts } from '../../../dictionaries/spell-dict.glossary';
import type { SpellDictPayload } from '../../../dictionaries/spell-dict.types';
import { StorageKey } from '../../enums/storage-key.enum';
import { boundedStrings, StorageService } from '../storage/storage.service';
import {
  buildSpellIndex,
  isArabic,
  isLatin,
  judgeWord,
  normalize,
  suggestWord,
  type SpellIndexData,
} from './spell-checker-util';

export { normalize } from './spell-checker-util';

const CACHE_LIMIT = 50_000;

type NSpellInstance = ReturnType<typeof nspell>;

@Injectable()
export class SpellCheckerService {
  private readonly storage = inject(StorageService);
  private enSpell: NSpellInstance | null = null;
  private arSpell: NSpellInstance | null = null;
  private contractWords = new Set<string>();
  private fallback: SpellIndexData | null = null;
  private fallbackLexicon = new Set<string>();
  private customWords: Set<string> | null = null;
  private readonly ignored = new Set<string>();
  private loading: Promise<void> | null = null;
  private vocabRaw: string[] = [];
  readonly cache = new Map<string, boolean>();

  get loaded() {
    return !!(this.enSpell && this.arSpell) || !!(this.fallback && this.fallback.list.length);
  }

  vocabulary(): readonly string[] {
    return this.vocabRaw;
  }

  load(base = SPELL_DICT_ASSET_BASE): Promise<void> {
    this.loading ??= this.loadOnce(base);
    return this.loading;
  }

  private async loadOnce(base: string): Promise<void> {
    const worker = this.spawnWorker();
    if (worker) {
      try {
        const payload = await this.runWorker(worker, base);
        if (payload) {
          this.enSpell = nspell(payload.en.aff, payload.en.dic);
          this.arSpell = nspell(payload.ar.aff, payload.ar.dic);
          this.contractWords = new Set(payload.contractWords.map(normalize).filter(Boolean));
          this.vocabRaw = payload.contractWords;
          this.cache.clear();
          return;
        }
      } catch {
        /* fall through */
      } finally {
        worker.terminate();
      }
    }
    await this.loadTxtFallback(base);
  }

  private spawnWorker(): Worker | null {
    try {
      return new Worker(new URL('../../../dictionaries/spell-dict.worker', import.meta.url), { type: 'module' });
    } catch {
      return null;
    }
  }

  private runWorker(worker: Worker, base: string): Promise<SpellDictPayload | null> {
    return new Promise((resolve, reject) => {
      const onMessage = (e: MessageEvent<SpellDictPayload | { type: 'fail' }>) => {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        if (e.data.type === 'ready') resolve(e.data);
        else resolve(null);
      };
      const onError = () => {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        reject(new Error('spell worker failed'));
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      worker.postMessage({ type: 'load', base });
    });
  }

  private async loadTxtFallback(base: string): Promise<void> {
    try {
      const fetchText = (url: string) => fetch(url).then(r => (r.ok ? r.text() : '')).catch(() => '');
      const [enTexts, arTexts] = await Promise.all([
        Promise.all(SPELL_DICT_GLOSSARY.en.map(f => fetchText(spellDictUrl(base, f)))),
        Promise.all(SPELL_DICT_GLOSSARY.ar.map(f => fetchText(spellDictUrl(base, f)))),
      ]);
      const sources = [mergeGlossaryTexts(...enTexts), mergeGlossaryTexts(...arTexts)];
      this.fallback = buildSpellIndex(sources);
      this.fallbackLexicon = new Set(this.fallback.words);
      this.vocabRaw = this.fallback.raw;
      this.enSpell = this.arSpell = null;
      this.cache.clear();
    } catch {
      this.fallback = null;
    }
  }

  private get custom(): Set<string> {
    return (this.customWords ??= new Set(
      this.storage.readJson(StorageKey.Dictionary, [], boundedStrings(20_000, 64)).map(normalize)
    ));
  }

  private known(n: string): boolean {
    return this.contractWords.has(n) || this.custom.has(n) || this.fallbackLexicon.has(n);
  }

  /** True for known words, and for anything this checker cannot judge (other scripts, acronyms). */
  check(word: string): boolean {
    const hit = this.cache.get(word);
    if (hit !== undefined) return hit;
    const ok = this.judge(word);
    if (this.cache.size >= CACHE_LIMIT) this.cache.clear();
    this.cache.set(word, ok);
    return ok;
  }

  private judge(word: string): boolean {
    if (!this.loaded) return true;
    const arabic = isArabic(word);
    if (!arabic && !isLatin(word)) return true;
    if (!arabic && word.length > 1 && word === word.toUpperCase()) return true;
    const n = normalize(word);
    if (this.ignored.has(n) || this.contractWords.has(n) || this.custom.has(n)) return true;
    if (this.enSpell && this.arSpell) {
      if (arabic) return this.arSpell.correct(word);
      return this.enSpell.correct(word);
    }
    return judgeWord(word, true, n => this.known(n), this.ignored);
  }

  /** Up to `max` dictionary words closest to the misspelling. */
  suggest(word: string, max = 5): string[] {
    if (!this.loaded) return [];
    const n = normalize(word);
    if (this.ignored.has(n)) return [];
    const arabic = isArabic(word);
    if (this.enSpell && this.arSpell) {
      const list = (arabic ? this.arSpell.suggest(word) : this.enSpell.suggest(word)).slice(0, max);
      if (list.length) return list;
    }
    return suggestWord(word, max, this.fallback);
  }

  add(word: string) {
    this.custom.add(normalize(word));
    this.cache.clear();
    this.storage.writeJson(StorageKey.Dictionary, [...this.custom]);
  }

  ignore(word: string) {
    this.ignored.add(normalize(word));
    this.cache.clear();
  }
}
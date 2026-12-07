import { computed, inject, Injectable, signal } from '@angular/core';
import {
  caretLanguage,
  ClauseTemplate,
  GalleryLang,
  insertClause,
  insertFragment,
  insertPage,
  PageTemplate,
  selectionFragment,
  variableText,
} from '../../../engine/building-blocks';
import {
  DESIGN_THEMES,
  DESIGNED_PAGES,
  DESIGNED_TEMPLATES,
} from '../../../shared/constants/gallery-designs.constants';
import {
  DesignedPage,
  DesignedTemplate,
  insertDesignedPage,
  insertDesignedTemplate,
  isBlankDocument,
} from '../../../engine/designed-blocks';
import {
  DesignedTable,
  insertDesignedTable,
  restyleTableAtCaret,
  TableDesignLook,
} from '../../../engine/designed-tables';
import { DESIGNED_TABLES } from '../../../shared/constants/gallery-tables.constants';
import { GalleryCategory, GalleryLangChoice, GalleryTab } from '../../enums/gallery.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { StorageKey } from '../../enums/storage-key.enum';
import { TranslationKey } from '../../i18n/translation-key';
import { GalleryDraft, SavedPart } from '../../models/gallery.models';
import { filterBySearch } from '../../utils/search-text.util';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { StorageService } from '../storage/storage.service';
import { CompanyLibraryService } from './company-library.service';
import { Cue } from '../../enums/cue.enum';
import { SoundService } from '../sound/sound.service';
import type { GalleryContent, GalleryStore } from './types/gallery.types';
import { GALLERY_LIMITS } from './constants/gallery.constants';

const CATEGORIES = new Set<string>(Object.values(GalleryCategory));

function isSavedPart(v: unknown): v is SavedPart {
  const p = v as SavedPart;
  return (
    !!p &&
    typeof p === 'object' &&
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    p.name.length <= GALLERY_LIMITS.name &&
    CATEGORIES.has(p.category) &&
    typeof p.xml === 'string' &&
    p.xml.length <= GALLERY_LIMITS.partChars &&
    typeof p.text === 'string' &&
    typeof p.savedAt === 'number'
  );
}

function isGalleryStore(v: unknown): v is GalleryStore {
  return (
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    Object.values(v).every(
      list => Array.isArray(list) && list.length <= GALLERY_LIMITS.parts && list.every(isSavedPart)
    )
  );
}

const clauseText = (c: ClauseTemplate) =>
  [c.ar.title, c.en.title, ...c.ar.body, ...c.en.body].join(' ');
const pageText = (p: PageTemplate | DesignedPage | DesignedTemplate | DesignedTable) =>
  [p.name.ar, p.name.en, p.description.ar, p.description.en].join(' ');

/**
 * Ready-made content: built-in clauses and pages, and "My content", the selections each person
 * saved in this browser. Everything inserts at the caret as one undo step.
 */
@Injectable()
export class GalleryService {
  private readonly session = inject(EditorSessionService);
  private readonly storage = inject(StorageService);
  private readonly feedback = inject(FeedbackService);
  private readonly sound = inject(SoundService);
  readonly company = inject(CompanyLibraryService);

  readonly tab = signal(GalleryTab.Clauses);
  readonly query = signal('');
  readonly langChoice = signal(GalleryLangChoice.Auto);
  readonly draft = signal<GalleryDraft | null>(null);
  readonly saveError = signal<TranslationKey | null>(null);
  /** The saved parts, read from storage the first time they are needed; `storeTick` follows each write. */
  private storeCache: GalleryStore | null = null;
  private readonly storeTick = signal(0);
  /** The built-in clauses and pages, fetched the first time the gallery shows them. */
  private readonly content = signal<GalleryContent | null>(null);
  private contentLoad: Promise<void> | null = null;
  readonly contentReady = computed(() => this.content() !== null);

  /** The language inserts go in, following the caret while the choice is automatic. */
  readonly lang = computed<GalleryLang>(() => {
    this.session.caretTick();
    const choice = this.langChoice();
    if (choice !== GalleryLangChoice.Auto)
      return choice === GalleryLangChoice.English ? GalleryLang.En : GalleryLang.Ar;
    return this.session.editor ? caretLanguage(this.session.editor) : GalleryLang.Ar;
  });
  readonly mine = computed(() => {
    this.storeTick();
    return this.readStore()[this.session.author()] ?? [];
  });
  readonly clauses = computed(() => filterBySearch(this.content()?.clauses ?? [], this.query(), clauseText));
  readonly pages = computed(() => filterBySearch(this.content()?.pages ?? [], this.query(), pageText));
  readonly mineFound = computed(() =>
    filterBySearch(this.mine(), this.query(), p => `${p.name} ${p.text}`)
  );
  readonly themes = DESIGN_THEMES;
  readonly themeId = signal(DESIGN_THEMES[0].id);
  readonly theme = computed(
    () => DESIGN_THEMES.find(t => t.id === this.themeId()) ?? DESIGN_THEMES[0]
  );
  readonly designedPages = computed(() => filterBySearch(DESIGNED_PAGES, this.query(), pageText));
  readonly designedTemplates = computed(() =>
    filterBySearch(DESIGNED_TEMPLATES, this.query(), pageText)
  );
  readonly tableLook = signal(TableDesignLook.Banded);
  readonly designedTables = computed(() => filterBySearch(DESIGNED_TABLES, this.query(), pageText));
  /** Whether the caret is in a table, which a design can then restyle. */
  readonly inTable = computed(() => {
    this.session.caretTick();
    return !!this.session.editor?.cellAt();
  });
  /** A starter document waiting for the person to confirm that it replaces the current content. */
  readonly pendingTemplate = signal<string | null>(null);

  open(tab?: GalleryTab): void {
    if (tab) this.pickTab(tab);
    void this.loadContent();
    this.session.openSide(SidePanel.Gallery);
  }

  loadContent(): Promise<void> {
    this.contentLoad ??= Promise.all([
      import('../../../shared/constants/gallery-clauses.constants'),
      import('../../../shared/constants/gallery-pages.constants'),
    ]).then(
      ([{ GALLERY_CLAUSES }, { GALLERY_PAGES }]) => this.content.set({ clauses: GALLERY_CLAUSES, pages: GALLERY_PAGES }),
      (err: unknown) => {
        this.contentLoad = null;
        throw err;
      }
    );
    return this.contentLoad;
  }

  pickTab(tab: GalleryTab): void {
    this.tab.set(tab);
    if (tab === GalleryTab.Company && !this.company.isAvailable) this.comingSoon();
  }

  /** A gallery text as it would be inserted, its variables in the editor's placeholder marks. */
  display(text: string): string {
    return this.session.editor ? variableText(text, this.session.editor) : text;
  }

  insertClause(id: string): void {
    const clause = this.content()?.clauses.find(c => c.id === id);
    if (!clause || !this.canInsert()) return;
    const lang = this.lang();
    let done = false;
    this.session.run(e => (done = insertClause(e, clause, lang)));
    if (done) this.sound.play(Cue.Pop);
  }

  insertPage(id: string): void {
    const page = this.content()?.pages.find(p => p.id === id);
    const view = this.session.view;
    if (!page || !view || !this.canInsert()) return;
    const lang = this.lang();
    let done = false;
    this.session.run(e => (done = insertPage(e, page, lang, view.pageOf)));
    if (done) this.sound.play(Cue.Pop);
    else this.feedback.info('WORD_EDITOR_GALLERY_PAGE_REFUSED');
  }

  insertDesignedPage(id: string): void {
    const page = DESIGNED_PAGES.find(p => p.id === id);
    const view = this.session.view;
    if (!page || !view || !this.canInsert()) return;
    const lang = this.lang();
    const theme = this.theme();
    let done = false;
    this.session.run(e => (done = insertDesignedPage(e, page, theme, lang, view.pageOf)));
    if (done) this.sound.play(Cue.Pop);
    else this.feedback.info('WORD_EDITOR_GALLERY_PAGE_REFUSED');
  }

  insertDesignedTable(id: string): void {
    const spec = DESIGNED_TABLES.find(t => t.id === id);
    if (!spec || !this.canInsert()) return;
    const [look, theme, lang] = [this.tableLook(), this.theme(), this.lang()];
    let done = false;
    this.session.run(e => (done = insertDesignedTable(e, spec, look, theme, lang)));
    if (done) this.sound.play(Cue.Pop);
    else this.feedback.info('WORD_EDITOR_GALLERY_TABLE_REFUSED');
  }

  /** Gives the table at the caret the chosen design and theme, keeping its text and size. */
  restyleTable(): void {
    if (!this.canInsert()) return;
    const [look, theme] = [this.tableLook(), this.theme()];
    let done = false;
    this.session.run(e => (done = restyleTableAtCaret(e, look, theme)));
    if (done) this.sound.play(Cue.Pop);
    else this.feedback.info('WORD_EDITOR_GALLERY_RESTYLE_REFUSED');
  }

  /** Puts a starter document into a blank document at once; otherwise asks first whether it replaces the content. */
  requestTemplate(id: string): void {
    const editor = this.session.editor;
    if (!editor || !DESIGNED_TEMPLATES.some(t => t.id === id) || !this.canInsert()) return;
    if (isBlankDocument(editor)) this.insertTemplate(id, false);
    else this.pendingTemplate.set(id);
  }

  confirmTemplate(): void {
    const id = this.pendingTemplate();
    this.pendingTemplate.set(null);
    if (id && this.canInsert()) this.insertTemplate(id, true);
  }

  cancelTemplate(): void {
    this.pendingTemplate.set(null);
  }

  private insertTemplate(id: string, replace: boolean): void {
    const template = DESIGNED_TEMPLATES.find(t => t.id === id);
    const view = this.session.view;
    if (!template || !view) return;
    const content = this.content();
    if (!content) {
      void this.loadContent().then(() => this.insertTemplate(id, replace));
      return;
    }
    const lang = this.lang();
    const theme = this.theme();
    let done = false;
    this.session.run(
      e =>
        (done = insertDesignedTemplate(
          e,
          template,
          content.clauses,
          theme,
          lang,
          view.pageOf,
          replace
        ))
    );
    if (done)
      this.feedback.success('WORD_EDITOR_GALLERY_TEMPLATE_INSERTED', { name: template.name[lang] });
  }

  insertSaved(id: string): void {
    const part = this.mine().find(p => p.id === id);
    if (!part || !this.canInsert()) return;
    let done = false;
    this.session.run(e => (done = insertFragment(e, part.xml)));
    if (!done) this.feedback.info('WORD_EDITOR_GALLERY_UNUSABLE');
  }

  /** Captures the selection for saving and opens My content on its form; pictures are refused, not dropped. */
  beginSave(): void {
    const editor = this.session.editor;
    if (!editor) return;
    const fragment = selectionFragment(editor);
    if ('refused' in fragment) {
      this.feedback.info(
        fragment.refused === 'objects'
          ? 'WORD_EDITOR_GALLERY_NO_OBJECTS'
          : 'WORD_EDITOR_GALLERY_SELECT_FIRST'
      );
      return;
    }
    if (fragment.xml.length > GALLERY_LIMITS.partChars) {
      this.feedback.info('WORD_EDITOR_GALLERY_TOO_BIG');
      return;
    }
    this.saveError.set(null);
    this.draft.set(fragment);
    this.open(GalleryTab.Mine);
  }

  cancelSave(): void {
    this.draft.set(null);
    this.saveError.set(null);
  }

  /** Saves the captured selection. Returns false, with the reason in `saveError`, when it cannot be kept. */
  save(name: string, category: GalleryCategory): boolean {
    const draft = this.draft();
    const clean = name.trim().slice(0, GALLERY_LIMITS.name);
    if (!draft) return false;
    if (!clean) return this.refuse('WORD_EDITOR_GALLERY_NAME_REQUIRED');
    if (this.mine().length >= GALLERY_LIMITS.parts) return this.refuse('WORD_EDITOR_GALLERY_FULL');
    const part: SavedPart = {
      id: newPartId(),
      name: clean,
      category,
      xml: draft.xml,
      text: draft.text,
      savedAt: Date.now(),
    };
    if (!this.write([part, ...this.mine()])) return false;
    this.draft.set(null);
    this.feedback.success('WORD_EDITOR_GALLERY_SAVED', { name: clean });
    return true;
  }

  rename(id: string, name: string): boolean {
    const clean = name.trim().slice(0, GALLERY_LIMITS.name);
    if (!clean) return this.refuse('WORD_EDITOR_GALLERY_NAME_REQUIRED');
    return this.write(this.mine().map(p => (p.id === id ? { ...p, name: clean } : p)));
  }

  remove(id: string): void {
    const before = this.mine();
    const part = before.find(p => p.id === id);
    if (!part || !this.write(before.filter(p => p.id !== id))) return;
    this.feedback.info('WORD_EDITOR_GALLERY_DELETED', { name: part.name }, {
      label: 'WORD_EDITOR_UNDO',
      valid: () => !this.mine().some(p => p.id === id),
      run: () => void this.write([...this.mine(), part]),
    });
  }

  share(id: string): void {
    const part = this.mine().find(p => p.id === id);
    if (!part) return;
    if (!this.company.isAvailable) return this.comingSoon();
    this.company.share(part).then(
      () => this.feedback.success('WORD_EDITOR_GALLERY_SHARED', { name: part.name }),
      () => this.feedback.info('WORD_EDITOR_GALLERY_SHARE_FAILED')
    );
  }

  comingSoon(): void {
    this.feedback.info('WORD_EDITOR_GALLERY_COMING_SOON');
  }

  private canInsert(): boolean {
    return !this.session.refuseReadOnly() && !this.session.untracked();
  }

  private refuse(key: TranslationKey): false {
    this.saveError.set(key);
    this.feedback.info(key);
    return false;
  }

  private readStore(): GalleryStore {
    return (this.storeCache ??= this.storage.readJson(StorageKey.Gallery, {}, isGalleryStore));
  }

  /** Keeps this person's list, refusing when the gallery would outgrow its share of browser storage. */
  private write(list: SavedPart[]): boolean {
    const next = { ...this.readStore(), [this.session.author()]: list };
    const json = JSON.stringify(next);
    if (json.length > GALLERY_LIMITS.storeChars || !this.storage.writeText(StorageKey.Gallery, json))
      return this.refuse('WORD_EDITOR_GALLERY_FULL');
    this.storeCache = next;
    this.storeTick.update(n => n + 1);
    this.saveError.set(null);
    return true;
  }
}

function newPartId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

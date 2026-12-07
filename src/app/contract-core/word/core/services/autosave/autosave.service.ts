import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { SecureFileService } from '../secure-file/secure-file.service';
import { StorageDb } from '../../enums/storage-db.enum';
import { ScheduleSlot } from '../../utils/schedule.util';
import { EDITOR_INDEXED_DB, EditorDbConnection, openEditorDb } from '../versions/versions.service';
import { Draft } from './models/autosave.model';
import { AUTOSAVE_DELAY_MS, AUTOSAVE_KEEP, AUTOSAVE_MAX_WAIT_MS, AUTOSAVE_QUIET_MS } from './constants/autosave.constants';

const STORE = 'drafts';
/** Larger documents are not kept: a quota error mid-session helps nobody. */
const MAX_DRAFT_BYTES = 50 * 1024 * 1024;

function isDraft(v: unknown): v is Draft {
  if (!v || typeof v !== 'object') return false;
  const d = v as Record<string, unknown>;
  return (
    typeof d['id'] === 'number' &&
    typeof d['doc'] === 'string' &&
    typeof d['time'] === 'number' &&
    Number.isFinite(d['time']) &&
    typeof d['size'] === 'number' &&
    d['data'] instanceof Blob &&
    d['data'].size <= MAX_DRAFT_BYTES
  );
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Autosave and recovery: ten seconds after a change the document is kept in this browser's
 * IndexedDB, per person and document, the last five copies only. On open a copy newer than the
 * file is offered back; a save by the host clears them. Storage that is full or blocked turns
 * autosave off for the session with one notice; the document itself is never affected.
 */
@Injectable()
export class AutosaveService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly secure = inject(SecureFileService);
  private readonly idb = inject(EDITOR_INDEXED_DB);

  /** A newer local copy than the opened file, waiting for Restore or Discard. */
  readonly offer = signal<{ time: number; id: number } | null>(null);
  /** When the last copy was kept, for the status line. */
  readonly lastSaved = signal<number | null>(null);
  private key = '';

  private readonly db = new EditorDbConnection(() => {
    if (!this.idb) return Promise.reject(new Error('IndexedDB unavailable'));
    return openEditorDb(this.idb, StorageDb.Autosave, d =>
      d.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true }).createIndex('doc', 'doc')
    );
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.cancel();
      this.db.close();
    });
  }
  private readonly timer = new ScheduleSlot();
  private waiting = false;
  /** A change came in the quiet stretch before the copy is due. */
  private typed = false;
  private waited = 0;
  private savedAt = -1;
  private off = false;
  private busy = false;
  /** A restored copy is opening: it is not offered again. */
  private restoring = false;
  /** Opens a restored copy; the shell sets it. */
  loader: ((data: Uint8Array) => Promise<void>) | null = null;

  /** The key copies are kept under: the person and the document (template id or file name). */
  static docKey(user: string, doc: string): string {
    return `${user.trim().toLowerCase()}::${doc.trim().toLowerCase()}`;
  }

  /** Starts watching a newly opened document and looks for a newer copy of it. */
  async attach(user: string, doc: string, opened: number | null): Promise<void> {
    this.cancel();
    this.key = AutosaveService.docKey(user, doc);
    this.savedAt = this.session.editor?.changes ?? -1;
    this.offer.set(null);
    if (this.restoring) {
      this.restoring = false;
      return;
    }
    if (this.off || !this.idb) return;
    try {
      const newest = (await this.list())[0];
      if (newest && (opened === null || newest.time > opened))
        this.offer.set({ time: newest.time, id: newest.id });
    } catch {
      this.off = true;
    }
  }

  /** Called after every change: one copy at most every ten seconds, while there are changes. */
  changed(): void {
    if (this.off || !this.key || this.session.doc?.previewing) return;
    this.typed = true;
    if (this.waiting) return;
    this.waiting = true;
    this.waited = AUTOSAVE_DELAY_MS;
    this.timer.after(() => this.listen(), AUTOSAVE_DELAY_MS - AUTOSAVE_QUIET_MS);
  }

  /** Starts a quiet stretch; the copy is kept at its end unless a change came during it. */
  private listen(): void {
    this.typed = false;
    this.timer.after(() => this.due(), AUTOSAVE_QUIET_MS);
  }

  private due(): void {
    if (this.typed && this.waited < AUTOSAVE_MAX_WAIT_MS) {
      this.waited += AUTOSAVE_QUIET_MS;
      return this.listen();
    }
    this.waiting = false;
    void this.keep();
  }

  /** Keeps a copy now, when the document changed since the last one. */
  async keep(): Promise<boolean> {
    const { doc, editor } = this.session;
    if (
      this.off ||
      this.busy ||
      !doc ||
      !editor ||
      !this.key ||
      editor.changes === this.savedAt ||
      !this.session.dirty() ||
      !this.idb
    )
      return false;
    this.busy = true;
    const changes = editor.changes;
    try {
      const data = await this.secure.seal(await doc.save());
      if (data.size > MAX_DRAFT_BYTES) return false;
      try {
        await this.add(data);
      } catch (err) {
        if (!isQuota(err)) throw err;
        await this.prune(1);
        await this.add(data);
      }
      await this.prune(AUTOSAVE_KEEP);
      this.savedAt = changes;
      this.lastSaved.set(Date.now());
      return true;
    } catch {
      this.off = true;
      this.feedback.info('WORD_EDITOR_MSG_AUTOSAVE_OFF');
      return false;
    } finally {
      this.busy = false;
    }
  }

  private async add(data: Blob): Promise<void> {
    await done(
      (await this.store('readwrite')).add({
        doc: this.key,
        time: Date.now(),
        size: data.size,
        data,
      })
    );
  }

  /** This document's copies, newest first. */
  async list(): Promise<Draft[]> {
    const all: unknown[] = await done((await this.store('readonly')).index('doc').getAll(this.key));
    return all
      .filter(isDraft)
      .filter(d => d.doc === this.key)
      .sort((a, b) => b.time - a.time || b.id - a.id);
  }

  /** Keeps only the newest `keep` copies of this document. */
  private async prune(keep: number): Promise<void> {
    const old = (await this.list()).slice(keep);
    if (!old.length) return;
    const s = await this.store('readwrite');
    for (const d of old) await done(s.delete(d.id));
  }

  /** Opens the offered copy in place of the file; it differs from the file until it is saved. */
  async restore(): Promise<void> {
    const o = this.offer();
    this.offer.set(null);
    if (!o || !this.loader) return;
    try {
      const d: unknown = await done((await this.store('readonly')).get(o.id));
      if (!isDraft(d)) return this.feedback.info('WORD_EDITOR_MSG_AUTOSAVE_UNREADABLE');
      this.restoring = true;
      await this.loader(new Uint8Array(await d.data.arrayBuffer()));
      this.restoring = false;
      this.session.savedChanges = -1;
      this.session.dirty.set(true);
      this.savedAt = this.session.editor?.changes ?? -1;
      this.feedback.info('WORD_EDITOR_MSG_AUTOSAVE_RESTORED');
    } catch {
      this.restoring = false;
      this.feedback.info('WORD_EDITOR_MSG_AUTOSAVE_UNREADABLE');
    }
  }

  /** Drops the offered copy and every other copy of this document. */
  async discard(): Promise<void> {
    this.offer.set(null);
    await this.clear();
  }

  /** After a successful save by the host: the kept copies are no longer needed. */
  async clear(): Promise<void> {
    this.cancel();
    this.savedAt = this.session.editor?.changes ?? -1;
    if (!this.key || !this.idb) return;
    try {
      await this.prune(0);
    } catch {
      // A blocked database has nothing of ours to clear.
    }
  }

  private async store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    if (!this.idb) throw new Error('IndexedDB unavailable');
    return this.db.store(STORE, mode);
  }

  private cancel(): void {
    this.timer.cancel();
    this.waiting = false;
  }
}

function isQuota(err: unknown): boolean {
  return err instanceof Error && (err.name === 'QuotaExceededError' || /quota/i.test(err.message));
}

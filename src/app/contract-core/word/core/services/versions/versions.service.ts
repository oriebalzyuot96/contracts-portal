import { DestroyRef, inject, Injectable, InjectionToken, signal } from '@angular/core';
import { StoredVersion, Version } from '../../models/version.models';
import { StorageDb } from '../../enums/storage-db.enum';

const STORE = 'versions';
/** Largest snapshot restored from the database. */
const MAX_VERSION_BYTES = 200 * 1024 * 1024;

/** The browser's IndexedDB, or null where there is none. The editor's databases open only through it. */
export const EDITOR_INDEXED_DB = new InjectionToken<IDBFactory | null>('dc-wce.indexed-db', {
  providedIn: 'root',
  factory: () => (typeof indexedDB === 'undefined' ? null : indexedDB),
});

/**
 * Opens one of the editor's databases. It closes itself when another tab or the logout wipe asks
 * to delete it, so the deletion is never blocked.
 */
export function openEditorDb(
  factory: IDBFactory,
  name: StorageDb,
  upgrade: (db: IDBDatabase) => void
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(name, 1);
    req.onupgradeneeded = () => upgrade(req.result);
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  });
}

/**
 * One connection to an editor database, opened on first use and kept for the owner's lifetime. A
 * connection that closed itself (see `openEditorDb`) is opened again on the next request.
 */
export class EditorDbConnection {
  private pending: Promise<IDBDatabase> | null = null;

  constructor(private readonly open: () => Promise<IDBDatabase>) {}

  async store(name: string, mode: IDBTransactionMode): Promise<IDBObjectStore> {
    const db = await this.connection();
    try {
      return db.transaction(name, mode).objectStore(name);
    } catch {
      this.pending = null;
      return (await this.connection()).transaction(name, mode).objectStore(name);
    }
  }

  close(): void {
    const pending = this.pending;
    this.pending = null;
    void pending?.then(db => db.close()).catch(() => undefined);
  }

  private connection(): Promise<IDBDatabase> {
    if (!this.pending) {
      const opening = this.open();
      this.pending = opening;
      opening.catch(() => {
        if (this.pending === opening) this.pending = null;
      });
    }
    return this.pending;
  }
}

function openDb(): Promise<IDBDatabase> {
  return openEditorDb(indexedDB, StorageDb.Versions, db =>
    db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true }).createIndex('file', 'file')
  );
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** A stored version with the expected field types and a .docx-sized blob. */
function isStoredVersion(v: unknown): v is StoredVersion {
  if (!v || typeof v !== 'object') return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s['id'] === 'number' &&
    typeof s['file'] === 'string' &&
    typeof s['time'] === 'number' &&
    Number.isFinite(s['time']) &&
    typeof s['author'] === 'string' &&
    typeof s['note'] === 'string' &&
    typeof s['size'] === 'number' &&
    s['data'] instanceof Blob &&
    s['data'].size <= MAX_VERSION_BYTES
  );
}

/** Local version history: snapshots of the .docx kept in this browser's IndexedDB. */
@Injectable()
export class VersionsService {
  /** Bumps after every save or delete, so open lists reload. */
  readonly revision = signal(0);
  private readonly db = new EditorDbConnection(openDb);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.db.close());
  }

  private objectStore(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    return this.db.store(STORE, mode);
  }

  async save(file: string, data: Blob, author: string, note: string): Promise<Version> {
    const entry: Omit<StoredVersion, 'id'> = {
      file,
      time: Date.now(),
      author,
      note,
      size: data.size,
      data,
    };
    const id = Number(await done((await this.objectStore('readwrite')).add(entry)));
    this.revision.update(n => n + 1);
    return { id, file, time: entry.time, author, note, size: data.size };
  }

  /** Versions of one file name, newest first, without their data. */
  async list(file: string): Promise<Version[]> {
    const all: unknown[] = await done((await this.objectStore('readonly')).index('file').getAll(file));
    // Entries are re-checked: the database is shared with anything else running on this origin.
    return all
      .filter(isStoredVersion)
      .map(({ id, file, time, author, note, size }) => ({ id, file, time, author, note, size }))
      .sort((a, b) => b.time - a.time);
  }

  async data(id: number): Promise<Blob | null> {
    const v: unknown = await done((await this.objectStore('readonly')).get(id));
    return isStoredVersion(v) ? v.data : null;
  }

  /** Deletes a version and returns it as it was stored, so it can be put back. */
  async remove(id: number): Promise<StoredVersion | null> {
    const store = await this.objectStore('readwrite');
    const v: unknown = await done(store.get(id));
    await done(store.delete(id));
    this.revision.update(n => n + 1);
    return isStoredVersion(v) ? v : null;
  }

  /** Puts a deleted version back under its own id, data, note and time. */
  async restore(v: StoredVersion): Promise<void> {
    await done((await this.objectStore('readwrite')).put(v));
    this.revision.update(n => n + 1);
  }
}

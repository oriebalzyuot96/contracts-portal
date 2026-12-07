import { Injectable, InjectionToken, Provider, inject } from '@angular/core';

/** Browser storage a feature fills with user or document data that must not outlive the session. */
export interface ClientDataWipeTargets {
  readonly localStorageKeys?: readonly string[];
  /** Keys that start with one of these (a draft stored per document). */
  readonly localStoragePrefixes?: readonly string[];
  readonly sessionStorageKeys?: readonly string[];
  readonly indexedDbNames?: readonly string[];
}

export const CLIENT_DATA_WIPE_TARGETS = new InjectionToken<readonly ClientDataWipeTargets[]>(
  'CLIENT_DATA_WIPE_TARGETS'
);

/**
 * Registers storage to clear on logout. Provide it at the application root so the wipe also
 * covers data left by an earlier session in which the feature was never opened.
 */
export function provideClientDataWipeTargets(targets: ClientDataWipeTargets): Provider {
  return { provide: CLIENT_DATA_WIPE_TARGETS, useValue: targets, multi: true };
}

@Injectable({ providedIn: 'root' })
export class ClientDataWipeService {
  private readonly targets = inject(CLIENT_DATA_WIPE_TARGETS, { optional: true }) ?? [];

  /**
   * Removes every registered key and database. Storage that is blocked or already gone is
   * skipped; the returned promise never rejects. A database still open in this tab is deleted
   * once its connections close.
   */
  wipe(): Promise<void> {
    const localKeys = this.collect(t => t.localStorageKeys);
    const sessionKeys = this.collect(t => t.sessionStorageKeys);
    const databases = this.collect(t => t.indexedDbNames);

    removeKeys(() => localStorage, localKeys);
    removeByPrefix(
      () => localStorage,
      this.collect(t => t.localStoragePrefixes)
    );
    removeKeys(() => sessionStorage, sessionKeys);

    return Promise.all(databases.map(deleteDatabase)).then(() => undefined);
  }

  private collect(pick: (t: ClientDataWipeTargets) => readonly string[] | undefined): string[] {
    return [...new Set(this.targets.flatMap(t => pick(t) ?? []))];
  }
}

function removeKeys(storage: () => Storage, keys: readonly string[]): void {
  for (const key of keys) {
    try {
      storage().removeItem(key);
    } catch {}
  }
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise(resolve => {
    try {
      if (typeof indexedDB === 'undefined') return resolve();
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

function removeByPrefix(storage: () => Storage, prefixes: readonly string[]): void {
  if (!prefixes.length) return;
  try {
    const store = storage();
    const doomed: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key !== null && prefixes.some(prefix => key.startsWith(prefix))) doomed.push(key);
    }
    for (const key of doomed) store.removeItem(key);
  } catch {}
}

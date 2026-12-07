import { RETIRED_LAYOUT_DB } from '../../constants/retired-storage.constants';

/**
 * Deletes the fields this browser kept from earlier uploads of a file. Nothing reads them, so a
 * document is only ever offered the form fields drawn in it.
 */
export function forgetStoredLayouts(factory: IDBFactory | null | undefined = globalIndexedDb()): void {
  try {
    factory?.deleteDatabase(RETIRED_LAYOUT_DB);
  } catch {
    // Blocked storage has nothing to delete.
  }
}

function globalIndexedDb(): IDBFactory | null {
  try {
    return globalThis.indexedDB ?? null;
  } catch {
    return null;
  }
}

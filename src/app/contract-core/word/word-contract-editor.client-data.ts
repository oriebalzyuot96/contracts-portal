import { ClientDataWipeTargets } from 'src/app/core/session/client-data-wipe.service';
import { StorageDb } from './core/enums/storage-db.enum';
import { StorageKey } from './core/enums/storage-key.enum';

/**
 * What the editor keeps in the browser that holds document text or personal data, cleared on
 * logout. Display preferences (theme, sound, view, accent) are not personal and stay.
 */
export const WCE_CLIENT_DATA: ClientDataWipeTargets = {
  indexedDbNames: [StorageDb.Autosave, StorageDb.Versions],
  localStorageKeys: [
    StorageKey.Users,
    StorageKey.Dictionary,
    StorageKey.SavedSignatures,
    StorageKey.Gallery,
    StorageKey.VoiceDictionary,
    StorageKey.CompletionWords,
  ],
};

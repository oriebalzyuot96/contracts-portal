import { DRAFT_KEY_PREFIX } from './draft.constants';
import { ClientDataWipeTargets } from 'src/app/core/session/client-data-wipe.service';

/** Where the last searches with hits are kept. They quote the contract, so they last for the tab only. */
export const RECENT_SEARCHES_KEY = 'dc-pdf-recent-searches';

/** Earlier builds kept the list in localStorage, so the wipe clears that copy too. */
export const PDF_EDITOR_CLIENT_DATA: ClientDataWipeTargets = {
  sessionStorageKeys: [RECENT_SEARCHES_KEY],
  localStorageKeys: [RECENT_SEARCHES_KEY],
  localStoragePrefixes: [DRAFT_KEY_PREFIX],
};

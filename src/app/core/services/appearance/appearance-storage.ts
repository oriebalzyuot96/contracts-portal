import { AppearanceStorageKey } from './appearance.enums';
import { CONTRACT_READING_STORAGE_KEY } from './contract-reading.models';
import { SHEET_THEME_STORAGE_KEY } from './sheet-theme.enums';

/** localStorage that never throws: private windows and blocked storage fall back to defaults. */
export const appearanceStorage = {
  read(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write(key: string, value: string | null): void {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // Storage unavailable: the choice lasts for this page only.
    }
  },
};

/**
 * Display choices belong to the device, not to an account: they stay through sign-out, which
 * otherwise empties the whole of localStorage.
 */
export const DEVICE_PREFERENCE_KEYS: readonly string[] = [
  ...Object.values(AppearanceStorageKey),
  CONTRACT_READING_STORAGE_KEY,
  SHEET_THEME_STORAGE_KEY,
];

/** Runs `clear` and puts the device's display choices back afterwards. */
export function keepingDevicePreferences(clear: () => void): void {
  const kept = DEVICE_PREFERENCE_KEYS.map(key => [key, appearanceStorage.read(key)] as const);
  clear();
  for (const [key, value] of kept) {
    if (value !== null) appearanceStorage.write(key, value);
  }
}

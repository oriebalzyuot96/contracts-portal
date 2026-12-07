import { StorageKey } from '../../../core/enums/storage-key.enum';
import { StorageService } from '../../../core/services/storage/storage.service';
import { parseColor, rgbaToHex } from '../../../core/utils/color.util';

export const RECENT_COLORS_MAX = 10;
const MAX_USERS = 50;

type RecentByUser = Record<string, string[]>;
type Store = Pick<StorageService, 'readJson' | 'writeJson'>;

function isRecentByUser(value: unknown): value is RecentByUser {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const lists = Object.values(value);
  return lists.length <= MAX_USERS && lists.every((l) => Array.isArray(l) && l.length <= RECENT_COLORS_MAX && l.every((c) => typeof c === 'string' && !!parseColor(c)));
}

function readAll(storage: Store): RecentByUser {
  return storage.readJson<RecentByUser>(StorageKey.RecentColors, {}, isRecentByUser);
}

/** The colours this user picked last, newest first. */
export function readRecentColors(storage: Store | null, user: string): string[] {
  if (!storage) return [];
  const all = readAll(storage);
  return Object.hasOwn(all, user) ? all[user] : [];
}

/** Puts a colour first in the user's recent list (once), keeps the newest ten, and returns the list. */
export function pushRecentColor(storage: Store | null, user: string, color: string): string[] {
  const c = parseColor(color);
  if (!c) return storage ? readRecentColors(storage, user) : [];
  const hex = rgbaToHex(c);
  const all = storage ? readAll(storage) : {};
  const own = Object.hasOwn(all, user) ? all[user] : [];
  const next = [hex, ...own.filter((x) => x !== hex)].slice(0, RECENT_COLORS_MAX);
  const others = Object.entries(all).filter(([u]) => u !== user).slice(0, MAX_USERS - 1);
  // Storage may be off; the list still holds for this panel.
  storage?.writeJson<RecentByUser>(StorageKey.RecentColors, Object.fromEntries([[user, next], ...others]));
  return next;
}

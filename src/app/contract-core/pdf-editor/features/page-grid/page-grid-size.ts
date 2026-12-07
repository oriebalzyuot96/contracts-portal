import { GRID_SIZE } from '../../constants/page-grid-2.constants';

const STORAGE_KEY = 'dc-pdf-page-grid-size';

export function clampGridSize(value: number): number {
  if (!Number.isFinite(value)) return GRID_SIZE.initial;
  const stepped = Math.round(value / GRID_SIZE.step) * GRID_SIZE.step;
  return Math.min(GRID_SIZE.max, Math.max(GRID_SIZE.min, stepped));
}

/** The remembered thumbnail width; the default when nothing usable is stored or storage is blocked. */
export function readGridSize(storage: Pick<Storage, 'getItem'> | null = safeStorage()): number {
  try {
    const stored = storage?.getItem(STORAGE_KEY);
    return stored ? clampGridSize(Number(stored)) : GRID_SIZE.initial;
  } catch {
    return GRID_SIZE.initial;
  }
}

/** Remembers a width and returns it as the grid will use it. */
export function writeGridSize(
  value: number,
  storage: Pick<Storage, 'setItem'> | null = safeStorage()
): number {
  const size = clampGridSize(value);
  try {
    storage?.setItem(STORAGE_KEY, String(size));
  } catch {
    // The choice then lasts until the grid closes.
  }
  return size;
}

function safeStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

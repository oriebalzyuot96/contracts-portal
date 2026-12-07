import { Injectable } from '@angular/core';
import { StorageKey } from '../../enums/storage-key.enum';

/**
 * The only door to browser storage. Private windows and blocked storage throw; every call here
 * swallows that, so the app keeps working for the session without saving.
 */
@Injectable()
export class StorageService {
  readText(key: StorageKey): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  writeText(key: StorageKey, value: string): boolean {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  /** Parsed JSON when it passes `guard`, otherwise `fallback`. */
  readJson<T>(key: StorageKey, fallback: T, guard: (value: unknown) => value is T): T {
    const raw = this.readText(key);
    if (raw === null) return fallback;
    try {
      const value: unknown = JSON.parse(raw);
      return guard(value) ? value : fallback;
    } catch {
      return fallback;
    }
  }

  writeJson<T>(key: StorageKey, value: T): boolean {
    return this.writeText(key, JSON.stringify(value));
  }
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

/** A short list of short strings (names, dictionary words): bounded so a tampered value cannot bloat the app. */
export function boundedStrings(max: number, maxLength: number) {
  return (value: unknown): value is string[] => isStringArray(value) && value.length <= max && value.every((v) => v.length > 0 && v.length <= maxLength);
}

export function isStringRecord(value: unknown): value is Record<string, string> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every((v) => typeof v === 'string');
}

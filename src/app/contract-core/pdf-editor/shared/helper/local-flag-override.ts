import { environment } from '../../../../../environments/environment';

/**
 * A `true`/`false` value a developer or tester saved in localStorage under `key`, or null.
 * Production builds ignore these overrides so a stored value cannot switch a feature there.
 */
export function localFlagOverride(key: string): boolean | null {
  if (environment.production || typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(key);
    if (stored === 'true' || stored === 'false') return stored === 'true';
  } catch {
    // Storage can be unavailable (private mode, sandboxed iframes).
  }
  return null;
}

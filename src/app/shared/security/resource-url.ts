const NAVIGABLE_SCHEMES = new Set(['http:', 'https:', 'blob:']);
const EMBEDDED_TYPES = /^data:(?:application\/pdf|image\/(?:png|jpe?g|gif|webp|bmp))[;,]/i;

export const BLANK_URL = 'about:blank';

/**
 * The address of a file that may be loaded into a frame or image: http(s), blob: and data: URLs
 * of PDF or raster-image content. javascript:, vbscript:, data:text/html, data:image/svg+xml and
 * every other scheme give null. The URL parser applies the browser's own normalisation (case,
 * tabs, newlines, leading control characters), so what is checked is what would be loaded.
 */
export function allowedResourceUrl(value: string | null | undefined): string | null {
  const raw = (value ?? '').trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw, window.location.href);
  } catch {
    return null;
  }
  if (url.protocol === 'data:') return EMBEDDED_TYPES.test(url.href) ? url.href : null;
  return NAVIGABLE_SCHEMES.has(url.protocol) ? raw : null;
}

/**
 * An address the page may navigate to: http(s) only, absolute or relative to this origin.
 * javascript:, data:, blob:, vbscript: and every other scheme give null, which closes script
 * execution and open redirects through a return URL that came from contract data.
 */
export function allowedNavigationUrl(value: string | null | undefined): string | null {
  const raw = (value ?? '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw, window.location.href);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * What a fetch may send along: cookies only to this origin. A host-supplied address on another
 * origin (including a protocol-relative "//host/file") is fetched without credentials.
 */
export function credentialsFor(url: string): RequestCredentials {
  try {
    return new URL(url, window.location.href).origin === window.location.origin
      ? 'include'
      : 'omit';
  } catch {
    return 'omit';
  }
}

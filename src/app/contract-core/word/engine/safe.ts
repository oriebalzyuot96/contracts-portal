/**
 * Guards for document-derived strings before they reach CSS, markup or the network. A .docx is
 * untrusted input: colours, font names and link targets are attacker-controlled text.
 */

const HEX6 = /^[0-9a-f]{6}$/i;
const CSS_HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const CSS_NAME = /^[a-z]{3,24}$/i;

/** A WordprocessingML ST_HexColor value ("FF0000") as "#FF0000"; null for "auto" or anything else. */
export function hexColor(value: string | null | undefined): string | null {
  return value && HEX6.test(value) ? '#' + value : null;
}

/** A CSS colour that can only be a hex value or a plain colour keyword; anything else is null. */
export function cssColor(value: string | null | undefined): string | null {
  if (!value) return null;
  // VML colours may carry a scheme index after the value: "#4f81bd [3204]".
  const v = value.trim().split(/\s+/)[0];
  if (CSS_HEX.test(v) || CSS_NAME.test(v)) return v;
  return HEX6.test(v) ? '#' + v : null;
}

/** A font family name with only letters, digits, spaces and a few name punctuation marks. */
export function fontName(value: string | null | undefined, fallback = 'Times New Roman'): string {
  const v = (value ?? '').replace(/[^\p{L}\p{M}\p{N} ._&+-]/gu, '').trim().slice(0, 64);
  return v || fallback;
}

/** Escapes text for an XML or HTML attribute or text node. */
export function escapeMarkup(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export type SafeLink = { kind: 'url'; href: string } | { kind: 'bookmark'; name: string };

const LINK_SCHEMES = new Set(['http:', 'https:', 'mailto:', 'tel:']);

/**
 * A link target that may be followed: http, https, mailto and tel addresses, and #bookmarks inside
 * the document. Everything else (javascript:, data:, vbscript:, file:, obfuscated variants) is null.
 * The URL parser applies the browser's own normalisation (case, tabs, newlines, leading controls),
 * so what is checked is exactly what would be opened.
 */
export function safeLink(target: string | null | undefined): SafeLink | null {
  if (!target) return null;
  const raw = target.trim();
  if (raw.startsWith('#')) {
    const name = raw.slice(1);
    return /^[\p{L}\p{N}_.-]{1,80}$/u.test(name) ? { kind: 'bookmark', name } : null;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!LINK_SCHEMES.has(url.protocol)) return null;
  if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.hostname) return null;
  return { kind: 'url', href: url.href };
}

/** An address typed by the author: "example.com" gains https://; unsafe schemes are refused (null). */
export function typedLink(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  if (v.startsWith('#')) return safeLink(v) ? v : null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(v) ? `mailto:${v}` : `https://${v}`;
  const link = safeLink(withScheme);
  return link?.kind === 'url' ? link.href : null;
}

/** A data: URL of a raster picture (PNG, JPEG, GIF or WebP), under the size limit. */
export function isPictureDataUrl(value: unknown, maxLength = 4_000_000): value is string {
  return typeof value === 'string' && value.length <= maxLength && /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}

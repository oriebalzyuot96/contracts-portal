/**
 * Characters XML 1.0 does not allow at all, even escaped: C0 controls other than tab, line feed and
 * carriage return, U+FFFE and U+FFFF, and a surrogate that is not half of a pair. A PDF's text can
 * hold any of them, and one of them makes Word refuse the whole document.
 */
const ILLEGAL_IN_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

const ENTITIES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

/** Text made safe for an XML text node or a quoted attribute: illegal characters dropped, markup characters escaped. */
export function escapeXml(text: string): string {
  return text.replace(ILLEGAL_IN_XML, '').replace(/[&<>"']/g, character => ENTITIES[character]);
}

const HEX_COLOUR = /^[0-9a-fA-F]{6}$/;

/** A colour as the six hex digits Word expects, or the fallback when the value is anything else. */
export function xmlColour(colour: string | null | undefined, fallback = '000000'): string {
  return colour && HEX_COLOUR.test(colour) ? colour : fallback;
}

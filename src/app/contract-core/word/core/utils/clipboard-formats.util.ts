/** What the system clipboard holds, by the formats Paste Special can use. */
export interface ClipboardFormats {
  html: string | null;
  text: string | null;
  image: Blob | null;
}

const EMPTY: ClipboardFormats = { html: null, text: null, image: null };

/**
 * Reads the clipboard's HTML, plain text and first picture. Needs the browser's clipboard
 * permission and a user gesture; where reading every format is refused, the plain text is tried
 * alone, and an unreadable clipboard comes back empty.
 */
export async function readClipboardFormats(): Promise<ClipboardFormats> {
  try {
    const items = (await navigator.clipboard?.read?.()) ?? [];
    const out: ClipboardFormats = { ...EMPTY };
    for (const item of items) {
      if (!out.html && item.types.includes('text/html'))
        out.html = await (await item.getType('text/html')).text();
      if (!out.text && item.types.includes('text/plain'))
        out.text = await (await item.getType('text/plain')).text();
      const image = item.types.find(t => t.startsWith('image/'));
      if (!out.image && image) out.image = await item.getType(image);
    }
    return out;
  } catch {
    try {
      return { ...EMPTY, text: (await navigator.clipboard?.readText?.()) ?? null };
    } catch {
      return { ...EMPTY };
    }
  }
}

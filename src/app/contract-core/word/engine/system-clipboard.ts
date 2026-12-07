/** The system clipboard as text; a missing or partial navigator.clipboard reads as empty and writes nothing. */
export const systemClipboard = {
  async read(): Promise<string | null> {
    const clipboard = navigator.clipboard;
    if (typeof clipboard?.readText !== 'function') return null;
    return clipboard.readText().catch(() => null);
  },

  async write(text: string): Promise<void> {
    const clipboard = navigator.clipboard;
    if (typeof clipboard?.writeText !== 'function') return;
    await clipboard.writeText(text).catch(() => undefined);
  },
};

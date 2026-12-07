/**
 * Shortcuts are written once, the Windows way ("Ctrl+Shift+E", alternatives split by " / "), and
 * shown with the Mac's symbols on a Mac. The same text turns into the key press that runs it.
 */

const MAC_NAMES: Record<string, string> = { Ctrl: '⌘', Alt: '⌥', Shift: '⇧', Enter: '↩', Escape: 'Esc', Up: '↑', Down: '↓' };

const CODES: Record<string, { key: string; code: string; shift?: boolean }> = {
  '/': { key: '/', code: 'Slash' },
  '`': { key: '`', code: 'Backquote' },
  '=': { key: '=', code: 'Equal' },
  '-': { key: '-', code: 'Minus' },
  '[': { key: '[', code: 'BracketLeft' },
  ']': { key: ']', code: 'BracketRight' },
  '>': { key: '>', code: 'Period', shift: true },
  '<': { key: '<', code: 'Comma', shift: true },
  Space: { key: ' ', code: 'Space' },
  Enter: { key: 'Enter', code: 'Enter' },
  Escape: { key: 'Escape', code: 'Escape' },
  Del: { key: 'Delete', code: 'Delete' },
  Up: { key: 'ArrowUp', code: 'ArrowUp' },
  Down: { key: 'ArrowDown', code: 'ArrowDown' },
};

export function isMacPlatform(nav: { platform?: string; userAgent?: string } | undefined = globalThis.navigator): boolean {
  return /Mac|iPhone|iPad|iPod/i.test(nav?.platform || nav?.userAgent || '');
}

/** The keys as this platform names them: Ctrl+B, or ⌘B on a Mac. */
export function formatKeys(keys: string, mac = isMacPlatform()): string {
  if (!mac) return keys;
  return keys
    .split(' / ')
    .map((alt) => alt.split('+').map((part) => MAC_NAMES[part] ?? part).join(''))
    .join(' / ');
}

/** The key press for the first alternative of a shortcut, or null for gestures such as Ctrl+Wheel. */
export function keysToEvent(keys: string): KeyboardEventInit | null {
  const parts = keys.split(' / ')[0].split('+');
  const name = parts.pop() ?? '';
  const mods = new Set(parts);
  const init: KeyboardEventInit = { ctrlKey: mods.has('Ctrl'), altKey: mods.has('Alt'), shiftKey: mods.has('Shift'), bubbles: true, cancelable: true };
  const special = CODES[name];
  if (special) return { ...init, key: special.key, code: special.code, shiftKey: init.shiftKey || !!special.shift };
  if (/^F\d{1,2}$/.test(name)) return { ...init, key: name, code: name };
  if (/^[A-Z]$/.test(name)) return { ...init, key: init.shiftKey ? name : name.toLowerCase(), code: `Key${name}` };
  if (/^\d$/.test(name)) return { ...init, key: name, code: `Digit${name}` };
  return null;
}

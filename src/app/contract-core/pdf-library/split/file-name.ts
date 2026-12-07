/** File names made from bookmark titles: any script kept, everything unsafe on a file system removed. */

const MAX_LENGTH = 120;
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
/** Characters Windows forbids, C0/C1 controls, and bidi embedding/override/isolate marks (spoofable). */
const UNSAFE = /[<>:"/\\|?*\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩﻿]/g;

/** A file name (no extension) from `title`; `fallback` when nothing usable is left. */
export function sanitizeFileName(title: string, fallback: string): string {
  let name = title.normalize('NFC').replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim();
  name = name.replace(/[. ]+$/, '').replace(/^[. ]+/, '');
  if (name.length > MAX_LENGTH) name = name.slice(0, MAX_LENGTH).replace(/[. ]+$/, '');
  if (!name) return fallback;
  return RESERVED.test(name) ? `_${name}` : name;
}

/** The names with ` (2)`, ` (3)`, ... added where a name repeats (case-insensitively). */
export function uniqueNames(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map(name => {
    let candidate = name;
    for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${name} (${n})`;
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

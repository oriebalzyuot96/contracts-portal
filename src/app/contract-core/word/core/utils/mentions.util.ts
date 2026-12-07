import { MentionQuery, MentionSegment } from '../models/comment-thread.models';

/** Longest name typed after @ that still counts as a mention being written. */
const MAX_QUERY = 40;

/** The "@name" being typed just before the caret, or null when the caret is not in one. */
export function mentionQuery(text: string, caret: number): MentionQuery | null {
  const at = text.lastIndexOf('@', caret - 1);
  if (at < 0 || (at > 0 && !/\s/.test(text[at - 1]))) return null;
  const query = text.slice(at + 1, caret);
  return query.length > MAX_QUERY || /[\n@]/.test(query) ? null : { start: at, query };
}

/** People whose name starts with (or contains) what was typed after the @. */
export function mentionMatches(users: readonly string[], query: string): string[] {
  const q = query.trim().toLocaleLowerCase();
  const starts = users.filter((u) => u.toLocaleLowerCase().startsWith(q));
  return [...starts, ...users.filter((u) => !starts.includes(u) && u.toLocaleLowerCase().includes(q))];
}

/**
 * Splits comment text into plain parts and "@name" mentions of known people. Mentions are saved
 * as plain text, so a file opened in Word shows "@name"; here they become chips.
 */
export function mentionSegments(text: string, names: readonly string[]): MentionSegment[] {
  const known = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length);
  const out: MentionSegment[] = [];
  let plain = '';
  let i = 0;
  while (i < text.length) {
    const name = text[i] === '@' && (i === 0 || /\s/.test(text[i - 1])) ? known.find((n) => text.startsWith(n, i + 1)) : undefined;
    if (name) {
      if (plain) out.push({ text: plain, mention: false });
      plain = '';
      out.push({ text: '@' + name, mention: true });
      i += name.length + 1;
    } else plain += text[i++];
  }
  if (plain) out.push({ text: plain, mention: false });
  return out;
}

/** Whether a comment mentions a person. */
export function mentions(text: string, name: string): boolean {
  return mentionSegments(text, [name]).some((s) => s.mention);
}

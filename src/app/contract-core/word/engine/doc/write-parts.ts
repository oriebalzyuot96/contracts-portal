/** Table-stream blocks of a Word 97-2003 file built from the positions the story writer logged: fields, bookmarks, notes and comments. */
import type { FlowComment } from '../export/flow';
import { ByteSink } from './write-bytes';
import { dttmOf } from './write-format';
import type { Marks } from './write-story';

const MAX_INITIALS = 9;

/** A PLC: character positions, then the data of each entry (the last position closes the list). */
function plc(cps: number[], end: number, data: (i: number) => number[]): Uint8Array {
  const out = new ByteSink();
  for (const cp of cps) out.u32(cp);
  out.u32(end);
  for (let i = 0; i < cps.length; i++) out.raw(data(i));
  return out.toBytes();
}

/** The field characters of one story, relative to its start; null when it has none. */
export function fieldPlc(marks: Marks, from: number, to: number): Uint8Array | null {
  const own = marks.fields.filter(f => f.cp >= from && f.cp < to);
  if (!own.length) return null;
  return plc(own.map(f => f.cp - from), to - from, i => [own[i].ch, own[i].flags]);
}

/** An extended string table with `extra` bytes after each string. */
function sttb(strings: string[], extra: (i: number) => number[]): Uint8Array {
  const out = new ByteSink().u16(0xffff).u16(strings.length).u16(extra(0).length);
  strings.forEach((s, i) => out.u16(s.length).utf16(s).raw(extra(i)));
  return out.toBytes();
}

export interface BookmarkBlocks {
  names: Uint8Array;
  starts: Uint8Array;
  ends: Uint8Array;
}

/** The bookmarks of the main text that have both ends, in the order of their starts. */
export function bookmarkBlocks(marks: Marks, textEnd: number): BookmarkBlocks | null {
  const list = [...marks.bookmarks.values()].filter(b => b.end !== null).sort((a, b) => a.start - b.start);
  if (!list.length) return null;
  return {
    names: sttb(list.map(b => b.name), () => []),
    starts: plc(list.map(b => b.start), textEnd, i => [i & 255, i >> 8, 0, 0]),
    ends: plc(list.map(b => b.end!), textEnd, () => []),
  };
}

/** Where each text of a story starts, then where the last ends and the story's extra closing mark. */
function textPlc(starts: number[], storyLength: number): Uint8Array {
  const out = new ByteSink();
  for (const s of starts) out.u32(s);
  return out.u32(storyLength - 1).u32(storyLength).toBytes();
}

/** Reference and text tables of footnotes or endnotes: where the marks are, and where each note's text starts in its story. */
export function noteBlocks(refs: number[], starts: number[], textEnd: number, storyLength: number): { ref: Uint8Array; txt: Uint8Array } | null {
  if (!refs.length) return null;
  return {
    ref: plc(refs, textEnd, i => [(i + 1) & 255, (i + 1) >> 8]),
    txt: textPlc(starts, storyLength),
  };
}

export interface CommentBlocks {
  refs: Uint8Array;
  txt: Uint8Array;
  owners: Uint8Array;
  /** AtrdExtra: an ATRDPost10 for each comment, with its date. */
  extra: Uint8Array;
  names: Uint8Array | null;
  starts: Uint8Array | null;
  ends: Uint8Array | null;
}

export interface PlacedComment {
  comment: FlowComment;
  index: number;
  ref: number;
  start: number | null;
  end: number | null;
}

/** The comments that have a reference mark in the text, in order of position. */
export function placedComments(marks: Marks, comments: FlowComment[]): PlacedComment[] {
  const out: PlacedComment[] = [];
  for (const [index, m] of marks.comments)
    if (m.ref !== null && comments[index]) out.push({ comment: comments[index], index, ref: m.ref, start: m.start, end: m.end });
  return out.sort((a, b) => a.ref - b.ref);
}

/** One ATRDPost10 of 18 bytes per comment: the date, no parent. */
function atrdExtra(placed: PlacedComment[]): Uint8Array {
  const out = new ByteSink();
  for (const p of placed) out.u32(dttmOf(p.comment.date)).u16(0).u32(0).u32(0).u32(0);
  return out.toBytes();
}

/** Tables of the comments: marks with author and initials, text starts, owners, and the ranges they cover. */
export function commentBlocks(placed: PlacedComment[], starts: number[], textEnd: number, storyLength: number): CommentBlocks | null {
  if (!placed.length) return null;
  const owners = [...new Set(placed.map(p => p.comment.author || 'Unknown'))];
  const ranged = placed.filter(p => p.start !== null && p.end !== null && p.end >= p.start).sort((a, b) => a.start! - b.start!);
  const refs = plc(
    placed.map(p => p.ref),
    textEnd,
    i => {
      const p = placed[i];
      const initials = p.comment.initials.slice(0, MAX_INITIALS);
      const d = new ByteSink().u16(initials.length).utf16(initials);
      for (let k = initials.length; k < MAX_INITIALS; k++) d.u16(0);
      d.u16(owners.indexOf(p.comment.author || 'Unknown')).u16(0).u16(0);
      d.u32(ranged.includes(p) ? p.index + 1 : 0xffffffff);
      return Array.from(d.toBytes());
    }
  );
  const own = new ByteSink();
  for (const o of owners) own.u16(o.length).utf16(o);
  return {
    refs,
    txt: textPlc(starts, storyLength),
    owners: own.toBytes(),
    extra: atrdExtra(placed),
    names: ranged.length ? sttb(ranged.map(() => ''), i => Array.from(new ByteSink().u16(0).u32(ranged[i].index + 1).u32(0xffffffff).toBytes())) : null,
    starts: ranged.length ? plc(ranged.map(p => p.start!), textEnd, i => [i & 255, i >> 8, 0, 0]) : null,
    ends: ranged.length ? plc(ranged.map(p => p.end!), textEnd, () => []) : null,
  };
}

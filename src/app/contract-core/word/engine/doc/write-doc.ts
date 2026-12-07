/**
 * The flow as a Word 97-2003 document ([MS-DOC] inside [MS-CFB]): a WordDocument stream with the
 * text, the formatted disk pages and the section properties, a 1Table stream with the piece table,
 * style sheet, fonts, bin tables, section table, header stories, lists, notes, comments, bookmarks,
 * fields and document properties, and a Data stream with the pictures. One piece of UTF-16 text; one
 * section (the last one's page setup). The text stream runs main text, footnotes, header stories,
 * comments, endnotes.
 */
import { writeCfb } from '../cfb/write';
import type { FlowDocument } from '../export/flow';
import type { PageGeometry } from '../page-setup';
import { FcLcb } from './fib';
import { drawingBlock, fspaPlc, textBoxPlc } from './write-escher';
import { listTables } from './write-lists';
import { bookmarkBlocks, commentBlocks, fieldPlc, noteBlocks, placedComments } from './write-parts';
import { binTable, chpFkps, PAGE, papFkps } from './write-fkp';
import { ByteSink, Sprm, SprmList } from './write-bytes';
import { stylesheet } from './write-styles';
import { Shared, Story, StoryWriter } from './write-story';

const TEXT_AT = 0x800;
const FIB_FCLCB = 0x98;
/** The FibRgFcLcb2002 layout: 136 pairs, with a FibRgCswNew of nFibNew 0x0101 after them. */
const FCLCB_COUNT = 136;
const NFIB_NEW = 0x0101;
const W_IDENT = 0xa5ec;
const NFIB = 0xc1;
const SEPARATOR_STORIES = 6;
/** Header stories of a section in Word's order: even header, header, even footer, footer, first header, first footer. */
const HEADER = 1;
const FOOTER = 3;
const DOP_SIZE = 84;
const DEFAULT_TAB = 720;

function fontTable(names: string[]): Uint8Array {
  const out = new ByteSink().u16(names.length).u16(0);
  for (const n of names) {
    out.u8(39 + (n.length + 1) * 2);
    out.raw(new Array(39).fill(0)).utf16(n).u16(0);
  }
  return out.toBytes();
}

/** An extended string table of plain strings. */
function sttbStrings(strings: string[]): Uint8Array {
  const out = new ByteSink().u16(0xffff).u16(strings.length).u16(0);
  for (const s of strings) out.u16(s.length).utf16(s);
  return out.toBytes();
}

function pieceTable(total: number): Uint8Array {
  const plc = new ByteSink().u32(0).u32(total).u16(0).u32(TEXT_AT).u16(0);
  return new ByteSink().u8(0x02).u32(plc.length).raw(plc.toBytes()).toBytes();
}

const BREAK_KINDS: Record<string, number> = { continuous: 0, nextColumn: 1, nextPage: 2, evenPage: 3, oddPage: 4 };

function sectionProps(g: PageGeometry, type: string): Uint8Array {
  const list = new SprmList()
    .byte(Sprm.SBkc, BREAK_KINDS[type] ?? 2)
    .word(Sprm.SPageWidth, g.width)
    .word(Sprm.SPageHeight, g.height)
    .byte(Sprm.SOrientation, g.landscape ? 2 : 1)
    .word(Sprm.SLeft, g.left)
    .word(Sprm.SRight, g.right)
    .word(Sprm.STop, g.top)
    .word(Sprm.SBottom, g.bottom)
    .word(Sprm.SHeader, 708)
    .word(Sprm.SFooter, 708);
  return list.toBytes();
}

/** Writes each block list as a story of its own and returns where each starts, relative to the story. */
function stories(story: Story, count: number, write: (i: number) => void): { starts: number[]; length: number } {
  if (!count) return { starts: [], length: 0 };
  const base = story.length;
  const starts: number[] = [];
  for (let i = 0; i < count; i++) {
    starts.push(story.length - base);
    write(i);
  }
  story.end('\r', 0, new Uint8Array(0));
  return { starts, length: story.length - base };
}

/** The document as a .doc file's bytes. */
export function documentDoc(flow: FlowDocument): Uint8Array {
  const shared = new Shared();
  const sheet = stylesheet(flow.styles ?? [], shared);
  const lists = listTables(flow.lists ?? [], shared);
  const story = new Story();
  const main = new StoryWriter(flow, shared, story, true);
  const side = new StoryWriter(flow, shared, story);
  main.blocks(flow.blocks);
  const ccpText = story.length;
  const marks = story.marks;

  const footnotes = (flow.footnotes ?? []).slice(0, marks.notes.footnote.length);
  const ftn = stories(story, footnotes.length, i => side.noteStory(footnotes[i].blocks));
  const hddStart = story.length;
  const bounds: number[] = [];
  const breaks = marks.sectionEnds;
  const known = flow.sections ?? [];
  const geometries = [...breaks.map((_, i) => known[i] ?? known[known.length - 1] ?? { geometry: flow.page, type: 'nextPage' }), known[known.length - 1] ?? { geometry: flow.page, type: 'nextPage' }];
  // The headers and footers belong to the first section; later sections inherit them.
  for (let k = 0; k < SEPARATOR_STORIES + 6 * geometries.length; k++) {
    bounds.push(story.length - hddStart);
    const blocks = k === SEPARATOR_STORIES + HEADER ? flow.header : k === SEPARATOR_STORIES + FOOTER ? flow.footer : [];
    if (!blocks.length) continue;
    side.blocks(blocks);
    story.end('\r', 0, new Uint8Array(0));
  }
  const ccpHdd = story.length - hddStart;
  bounds.push(ccpHdd);
  const placed = placedComments(marks, flow.comments ?? []);
  const atnStart = story.length;
  const atn = stories(story, placed.length, i => side.commentStory(placed[i].comment.paragraphs));
  const endnotes = (flow.endnotes ?? []).slice(0, marks.notes.endnote.length);
  const ednStart = story.length;
  const edn = stories(story, endnotes.length, i => side.noteStory(endnotes[i].blocks));
  const boxIndexes = [...marks.boxes.keys()].sort((a, b) => marks.boxes.get(a)! - marks.boxes.get(b)!);
  const ordered = boxIndexes.map(i => flow.textBoxes![i]);
  const txbx = stories(story, ordered.length, i => {
    side.blocks(ordered[i].blocks);
    story.end('\r', 0, new Uint8Array(0));
  });
  const total = story.length;
  const fcOf = (cp: number) => TEXT_AT + cp * 2;

  const word = new ByteSink();
  word.raw(new Array(TEXT_AT).fill(0)).utf16(story.text).align(PAGE);
  const papPages = papFkps(story.pap, fcOf);
  const papFirst = word.length / PAGE;
  for (const p of papPages) word.raw(p.page);
  const chpPages = chpFkps(story.chp, total, fcOf);
  const chpFirst = word.length / PAGE;
  for (const p of chpPages) word.raw(p.page);
  const sepAt: number[] = [];
  for (const s of geometries) {
    const props = sectionProps(s.geometry, s.type);
    sepAt.push(word.length);
    word.u16(props.length).raw(props).align(2);
  }
  word.align(PAGE);

  const table = new ByteSink();
  const entries = new Map<FcLcb, [number, number]>();
  const put = (index: FcLcb, bytes: Uint8Array | null | undefined) => {
    if (!bytes) return;
    entries.set(index, [table.length, bytes.length]);
    table.raw(bytes);
  };
  put(FcLcb.StshfOrig, sheet);
  put(FcLcb.Stshf, sheet);
  put(FcLcb.SttbfFfn, fontTable(shared.fonts.length ? shared.fonts : ['Arial']));
  put(FcLcb.Clx, pieceTable(total));
  put(FcLcb.PlcfBteChpx, binTable(chpPages, chpFirst));
  put(FcLcb.PlcfBtePapx, binTable(papPages, papFirst));
  const sed = new ByteSink().u32(0);
  for (const end of breaks) sed.u32(end);
  sed.u32(ccpText);
  for (const at of sepAt) sed.u16(0).u32(at).u16(0).u32(0xffffffff);
  put(FcLcb.PlcfSed, sed.toBytes());
  const hdd = new ByteSink();
  for (const b of bounds) hdd.u32(b);
  put(FcLcb.PlcfHdd, hdd.toBytes());
  if (shared.authors.length) put(FcLcb.SttbfRMark, sttbStrings(shared.authors));
  put(FcLcb.PlfLst, lists?.lst);
  put(FcLcb.PlfLfo, lists?.lfo);
  put(FcLcb.PlcfFldMom, fieldPlc(marks, 0, ccpText));
  put(FcLcb.PlcfFldFtn, fieldPlc(marks, ccpText, ccpText + ftn.length));
  put(FcLcb.PlcfFldHdr, fieldPlc(marks, hddStart, hddStart + ccpHdd));
  put(FcLcb.PlcfFldAtn, fieldPlc(marks, atnStart, atnStart + atn.length));
  put(FcLcb.PlcfFldEdn, fieldPlc(marks, ednStart, ednStart + edn.length));
  const bookmarks = bookmarkBlocks(marks, ccpText);
  put(FcLcb.SttbfBkmk, bookmarks?.names);
  put(FcLcb.PlcfBkf, bookmarks?.starts);
  put(FcLcb.PlcfBkl, bookmarks?.ends);
  const ftnBlocks = noteBlocks(marks.notes.footnote.slice(0, footnotes.length), ftn.starts, ccpText, ftn.length);
  put(FcLcb.PlcffndRef, ftnBlocks?.ref);
  put(FcLcb.PlcffndTxt, ftnBlocks?.txt);
  const ednBlocks = noteBlocks(marks.notes.endnote.slice(0, endnotes.length), edn.starts, ccpText, edn.length);
  put(FcLcb.PlcfendRef, ednBlocks?.ref);
  put(FcLcb.PlcfendTxt, ednBlocks?.txt);
  const comments = commentBlocks(placed, atn.starts, ccpText, atn.length);
  put(FcLcb.PlcfandRef, comments?.refs);
  put(FcLcb.PlcfandTxt, comments?.txt);
  put(FcLcb.GrpXstAtnOwners, comments?.owners);
  put(FcLcb.AtrdExtra, comments?.extra);
  put(FcLcb.SttbfAtnBkmk, comments?.names);
  put(FcLcb.PlcfAtnBkf, comments?.starts);
  put(FcLcb.PlcfAtnBkl, comments?.ends);
  const dop = new Array(DOP_SIZE).fill(0);
  dop[10] = DEFAULT_TAB & 255;
  dop[11] = DEFAULT_TAB >> 8;
  put(FcLcb.Dop, Uint8Array.from(dop));
  if (ordered.length) {
    put(FcLcb.DggInfo, drawingBlock(ordered));
    put(FcLcb.PlcSpaMom, fspaPlc(boxIndexes.map(i => marks.boxes.get(i)!), ordered, ccpText));
    put(FcLcb.PlcftxbxTxt, textBoxPlc(txbx.starts, txbx.length));
  }

  const bytes = word.toBytes();
  const v = new DataView(bytes.buffer);
  v.setUint16(0, W_IDENT, true);
  v.setUint16(2, NFIB, true);
  v.setUint16(6, flow.rtl ? 0x0401 : 0x0409, true);
  v.setUint16(0x0a, 0x0200, true);
  v.setUint16(0x20, 14, true);
  v.setUint16(0x3e, 22, true);
  const lw = (i: number, value: number) => v.setInt32(0x40 + i * 4, value, true);
  lw(0, bytes.length);
  lw(3, ccpText);
  lw(4, ftn.length);
  lw(5, ccpHdd);
  lw(7, atn.length);
  lw(8, edn.length);
  lw(9, txbx.length);
  v.setUint16(FIB_FCLCB, FCLCB_COUNT, true);
  for (const [index, [fc, lcb]] of entries) {
    v.setUint32(FIB_FCLCB + 2 + index * 8, fc, true);
    v.setUint32(FIB_FCLCB + 2 + index * 8 + 4, lcb, true);
  }
  const csw = FIB_FCLCB + 2 + FCLCB_COUNT * 8;
  v.setUint16(csw, 2, true);
  v.setUint16(csw + 2, NFIB_NEW, true);

  const streams = new Map<string, Uint8Array>([
    ['WordDocument', bytes],
    ['1Table', table.toBytes()],
  ]);
  if (shared.data.length) streams.set('Data', shared.data.toBytes());
  return writeCfb(streams);
}

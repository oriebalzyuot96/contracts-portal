/** Where everyone else's caret and selection are in a shared document, and where this person's are. */
import { type Block, type Paragraph, paragraphLength, type Pos, walkParagraphs } from '../../../engine/model';
import type { Editor } from '../../../engine/editor';
import type { EditorView, PeerMark } from '../../../engine/view';
import { W14_NS } from '../../../engine/xml';
import { Cancel, scheduleAfter } from '../../utils/schedule.util';
import { COLOR_SLOTS, PRESENCE_EVERY, PRESENCE_FLAG_MS } from './constants/collaboration-service.constants';
import type { BlockIndex, CollabUser, PresencePoint } from './models/collaboration.model';
import type { CursorMessage } from './types/collaboration.types';

const paraKey = (p: Paragraph) => p.shell?.getAttributeNS(W14_NS, 'paraId') || null;

export function colorSlot(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (h % COLOR_SLOTS) + 1;
}

/** The body range of each top-level block someone else holds, by that person's colour slot. */
export function lockRanges(
  body: Block[],
  keys: (string | null)[],
  locks: Record<string, string>,
  me: string | null
): Map<number, { from: Pos; to: Pos }[]> {
  const bySlot = new Map<number, { from: Pos; to: Pos }[]>();
  for (let n = 0; n < keys.length; n++) {
    const key = keys[n];
    const holder = key ? locks[key] : null;
    if (!holder || holder === me) continue;
    const paras = [...walkParagraphs([body[n]])];
    if (!paras.length) continue;
    const last = paras[paras.length - 1];
    const slot = colorSlot(holder);
    const list = bySlot.get(slot) ?? [];
    list.push({ from: { pid: paras[0].id, off: 0 }, to: { pid: last.id, off: paragraphLength(last) } });
    bySlot.set(slot, list);
  }
  return bySlot;
}

export interface PresenceHost {
  send(message: object): void;
  name(): string;
  me(): string | null;
  users(): CollabUser[];
  view(): EditorView | null;
  editor(): Editor | null;
  body(): Block[] | null;
  /** The block index of the current document state; a new object whenever it was rebuilt. */
  index(): BlockIndex | null;
}

interface RemoteCursor {
  name: string;
  anchor: PresencePoint;
  focus: PresencePoint;
  at: number;
}

/**
 * Positions travel as a paragraph's w14:paraId and an offset in it, since paragraph ids are this
 * screen's own. A caret is sent at most every PRESENCE_EVERY ms, the last one always going out.
 */
export class CollabPresence {
  private readonly peers = new Map<string, RemoteCursor>();
  private lastSent = '';
  private sentAt = -Infinity;
  private timer: Cancel | null = null;
  private painted = false;
  private keys: { index: BlockIndex; byKey: Map<string, Paragraph> } | null = null;

  constructor(private readonly host: PresenceHost) {}

  /** The caret or selection moved, or block keys were written: sends it when it differs from the last one sent. */
  moved(): void {
    if (this.timer) return;
    const wait = this.sentAt + PRESENCE_EVERY - Date.now();
    if (wait <= 0) this.flush();
    else this.timer = scheduleAfter(() => this.flush(), wait);
  }

  receive(m: CursorMessage): void {
    if (!m.from || m.from === this.host.me()) return;
    if (m.anchor && m.focus) this.peers.set(m.from, { name: m.name, anchor: m.anchor, focus: m.focus, at: Date.now() });
    else this.peers.delete(m.from);
    this.paint();
  }

  /** The room changed: forgets the carets of people who left. */
  usersChanged(): void {
    const here = new Set(this.host.users().map(u => u.id));
    let gone = false;
    for (const id of [...this.peers.keys()])
      if (!here.has(id)) {
        this.peers.delete(id);
        gone = true;
      }
    if (gone) this.paint();
  }

  /** Draws the others' carets and selections again; costs nothing while nobody else has one. */
  paint(): void {
    const view = this.host.view();
    if (!view || (!this.peers.size && !this.painted)) return;
    const now = Date.now();
    const users = this.host.users();
    const marks: PeerMark[] = [];
    for (const [id, c] of this.peers) {
      const anchor = this.toPos(c.anchor);
      const focus = this.toPos(c.focus);
      if (!anchor || !focus) continue;
      const name = users.find(u => u.id === id)?.name || c.name;
      marks.push({ slot: colorSlot(id), name, anchor, focus, fadeIn: PRESENCE_FLAG_MS - (now - c.at) });
    }
    view.drawPeers(marks);
    this.painted = marks.length > 0;
  }

  reset(): void {
    this.timer?.();
    this.timer = null;
    this.peers.clear();
    this.lastSent = '';
    this.sentAt = -Infinity;
    this.keys = null;
    this.paint();
  }

  private flush(): void {
    this.timer = null;
    const message = this.current();
    const text = JSON.stringify(message);
    if (text === this.lastSent) return;
    this.lastSent = text;
    this.sentAt = Date.now();
    this.host.send(message);
  }

  private current(): Omit<CursorMessage, 'from'> {
    const editor = this.host.editor();
    const hidden = { type: 'cursor' as const, name: this.host.name(), anchor: null, focus: null };
    if (!editor || editor.story !== null) return hidden;
    const anchor = this.toPoint(editor.sel.anchor);
    const focus = this.toPoint(editor.sel.focus);
    return anchor && focus ? { ...hidden, anchor, focus } : hidden;
  }

  /** Paragraphs by key, built only for drawing what came in, and again only once the body has changed. */
  private byKey(): Map<string, Paragraph> | null {
    const index = this.host.index();
    const body = this.host.body();
    if (!index || !body) return null;
    if (this.keys?.index !== index) {
      const byKey = new Map<string, Paragraph>();
      for (const p of walkParagraphs(body)) {
        const key = paraKey(p);
        if (key) byKey.set(key, p);
      }
      this.keys = { index, byKey };
    }
    return this.keys.byKey;
  }

  private toPoint(pos: Pos): PresencePoint | null {
    const index = this.host.index();
    const body = this.host.body();
    const n = index?.at.get(pos.pid);
    if (!body || n === undefined) return null;
    for (const para of walkParagraphs([body[n]]))
      if (para.id === pos.pid) {
        const p = paraKey(para);
        return p ? { p, off: pos.off } : null;
      }
    return null;
  }

  private toPos(point: PresencePoint): Pos | null {
    const para = this.byKey()?.get(point.p);
    return para ? { pid: para.id, off: Math.min(Math.max(0, point.off), paragraphLength(para)) } : null;
  }
}

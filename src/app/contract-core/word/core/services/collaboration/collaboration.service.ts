import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import type { BlockOp, BlockState } from '../../../engine/collab';
import { Block, walkParagraphs } from '../../../engine/model';
import { WordCollaboration } from '../../models/embed.models';
import { base64Bytes, blobBase64 } from '../../utils/embed-source.util';
import { EditorEventsService } from '../events/editor-events.service';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { Cancel, scheduleAfter, scheduleEvery } from '../../utils/schedule.util';
import { identity } from '../../utils/identity.util';
import type { BlockIndex, CollabUser, ServerUser } from './models/collaboration.model';
import type { CollabEngine, CollabReload, ServerMessage } from './types/collaboration.types';
import type { Editor } from '../../../engine/editor';
import { CollabStatus } from '../../enums/collab-status.enum';
import { IDLE, MAX_FAILED_TRIES, RELEASE_AFTER, RETRY_MAX, SEND_DELAY, SWEEP } from './constants/collaboration.constants';
import { CollabFollow, revealBlock } from './collab-follow';
import { COLOR_SLOTS } from './constants/collaboration-service.constants';
import { colorSlot, CollabPresence, lockRanges } from './collab-presence';

export { colorSlot } from './collab-presence';

/**
 * Real-time co-editing of the open document with everyone else in the same room. Each person holds
 * the paragraphs (or tables) they type in; nobody else can type there until they move on, so two
 * people never edit the same paragraph at once. Changes travel paragraph by paragraph; anything a
 * paragraph cannot carry (new pictures, moved blocks, styles, comments, headers) goes as a whole
 * copy of the document.
 */
@Injectable()
export class CollaborationService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);

  readonly connected = signal(false);
  readonly status = signal<CollabStatus>(CollabStatus.Off);
  readonly me = signal<string | null>(null);
  readonly users = signal<CollabUser[]>([]);
  /** Block key to the connection holding it. */
  readonly locks = signal<Record<string, string>>({});
  /** Everyone else in the room. */
  readonly others = computed(() => this.users().filter(u => u.id !== this.me()));
  /** The person editing the block the caret is in, when it is someone else. */
  readonly editingHere = signal<CollabUser | null>(null);
  readonly follow = new CollabFollow(() => this.users(), caret => this.reveal(caret));
  private readonly presence = new CollabPresence({
    send: m => this.send(m),
    name: () => this.config?.name ?? '',
    me: () => this.me(),
    users: () => this.users(),
    view: () => this.session.view,
    editor: () => this.session.editor,
    body: () => this.session.doc?.body ?? null,
    index: () => this.indexNow(),
  });

  private engine: CollabEngine | null = null;
  private config: WordCollaboration | null = null;
  private reload: CollabReload | null = null;
  private socket: WebSocket | null = null;
  private retry = 1000;
  private retryTimer: Cancel | null = null;
  /** Consecutive tries that closed before the server welcomed us. */
  private failedTries = 0;
  private sendTimer: Cancel | null = null;
  private sweepTimer: Cancel | null = null;
  private base: BlockState | null = null;
  /** Blocks this person holds, with when they last changed one. */
  private held = new Map<string, number>();
  private caretKey: string | null = null;
  /** Set while someone else's copy or changes are going in, so they are not sent back. */
  private applying = false;
  private snapshotting = false;
  private readonly events = inject(EditorEventsService, { optional: true });
  /** Bumped whenever block keys may have been written, which the editor's change count does not see. */
  private keysEpoch = 0;
  private index: BlockIndex | null = null;
  /** The last paint shaded at least one block, so the next one with nothing to shade must clear it. */
  private painted = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  private setStatus(status: CollabStatus): void {
    this.status.set(status);
    this.events?.collabStatus.set(status);
  }

  get active(): boolean {
    return !!this.config;
  }

  /** Joins a room (or leaves it, for null). The document is shared once it is open. */
  async start(config: WordCollaboration | null, reload: CollabReload): Promise<void> {
    if (config?.url === this.config?.url && config?.name === this.config?.name) return;
    this.stop();
    if (!config?.url) return;
    this.config = config;
    this.reload = reload;
    this.setStatus(CollabStatus.Connecting);
    this.failedTries = 0;
    this.retry = 1000;
    this.engine = await import('../../../engine/collab');
    this.sweepTimer = scheduleEvery(() => this.sweep(), SWEEP);
    if (this.session.doc) this.attached();
  }

  stop(): void {
    this.config = null;
    this.retryTimer?.();
    this.sendTimer?.();
    this.sweepTimer?.();
    this.retryTimer = this.sendTimer = this.sweepTimer = null;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
    if (this.session.view) this.session.view.lockGate = null;
    this.reset();
    this.setStatus(CollabStatus.Off);
  }

  /** The shell opened a document: wires the view, and joins the room the first time. */
  attached(): void {
    const view = this.session.view;
    if (!this.config || !this.engine || !view) return;
    view.lockGate = (a, b) => this.mayEdit(a.pid, b.pid);
    this.ensureKeys(this.session.editor);
    this.rebase();
    this.repaint();
    if (!this.applying && !this.socket) void this.connect();
  }

  /** The document changed here; the change goes out shortly. */
  changed(): void {
    if (!this.config || this.applying || !this.socket) return;
    this.follow.stop();
    if (!this.sendTimer) this.sendTimer = scheduleAfter(() => this.flushNow(), SEND_DELAY);
  }

  /** The caret moved: tells the others which block it is in. */
  caretMoved(): void {
    if (!this.config || !this.engine) return;
    if (this.connected()) this.presence.moved();
    const key = this.currentKey();
    this.updateEditingHere(key);
    if (key === this.caretKey) return;
    this.caretKey = key;
    this.send({ type: 'caret', key });
  }

  // ---- connection ----

  private async connect(): Promise<void> {
    const config = this.config;
    if (!config || !this.session.doc) return;
    let socket: WebSocket;
    try {
      socket = new WebSocket(config.url);
    } catch {
      this.giveUpOrRetry(false);
      return;
    }
    this.socket = socket;
    let welcomed = false;
    socket.onopen = async () => {
      this.retry = 1000;
      const doc = this.session.doc;
      if (!doc) return;
      const docx = await blobBase64(await doc.save());
      if (this.socket !== socket || config !== this.config) return;
      socket.send(JSON.stringify({ type: 'hello', name: config.name, snapshot: docx }));
    };
    // One message at a time: a patch must not land while an earlier snapshot is still opening.
    let inbox = Promise.resolve();
    socket.onmessage = e => {
      if (!welcomed && typeof e.data === 'string' && e.data.includes('"welcome"')) welcomed = true;
      inbox = inbox.then(() => this.receive(socket, e.data)).catch(() => undefined);
    };
    // A refused connection also raises error; close follows and handles it, so nothing is logged here.
    socket.onerror = () => undefined;
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.reset();
      this.paint();
      if (!this.config) return;
      this.giveUpOrRetry(welcomed);
    };
  }

  /**
   * Retries with a growing wait. A server that never answers (not deployed yet) is given up on after a
   * few tries: no message, no more attempts, and the editor carries on for a single person.
   */
  private giveUpOrRetry(wasLive: boolean): void {
    this.failedTries = wasLive ? 0 : this.failedTries + 1;
    if (this.failedTries >= MAX_FAILED_TRIES) {
      this.setStatus(CollabStatus.Unavailable);
      return;
    }
    this.setStatus(CollabStatus.Connecting);
    this.retryTimer = scheduleAfter(() => void this.connect(), this.retry);
    this.retry = Math.min(this.retry * 2, RETRY_MAX);
  }

  private async receive(socket: WebSocket, data: unknown): Promise<void> {
    if (socket !== this.socket || typeof data !== 'string') return;
    let m: ServerMessage;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    switch (m.type) {
      case 'welcome':
        this.me.set(m.you);
        this.connected.set(true);
        this.setStatus(CollabStatus.Live);
        this.failedTries = 0;
        this.setUsers(m.users);
        // Others were already here: their copy wins over the file this person opened.
        if (m.users.length > 1 && m.snapshot) {
          await this.replace(m.snapshot);
          this.applyOps(m.patches.flatMap(p => p.ops));
          this.feedback.info('WORD_EDITOR_MSG_COLLAB_JOINED');
        } else {
          // Saving the copy for hello can rewrite parts of the package; start counting changes from here.
          this.rebase();
        }
        this.setLocks(m.locks);
        this.presence.moved();
        break;
      case 'presence':
        this.setUsers(m.users);
        break;
      case 'locks':
        this.setLocks(m.locks);
        break;
      case 'patch':
        if (m.from === this.me()) break;
        this.flushNow();
        this.applyOps(m.ops);
        break;
      case 'snapshot':
        if (m.from === this.me()) break;
        this.flushNow();
        await this.replace(m.docx);
        break;
      case 'reject':
        this.setLocks(m.locks);
        this.feedback.info('WORD_EDITOR_MSG_COLLAB_LOCKED');
        // Our copy now differs from everyone else's: join again to take theirs.
        socket.close();
        break;
      case 'cursor':
        this.presence.receive(m);
        break;
      case 'needSnapshot':
        void this.sendSnapshot();
        break;
    }
  }

  private send(message: object): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  // ---- sending ----

  private flushNow(): void {
    this.sendTimer?.();
    this.sendTimer = null;
    const { editor, doc } = this.session;
    if (!this.engine || !editor || !doc || !this.base || this.applying) return;
    this.ensureKeys(editor);
    const diff = this.engine.diffBlocks(this.base, doc.body);
    const now = Date.now();
    for (const key of diff.touched) {
      if (this.locks()[key] !== this.me()) this.send({ type: 'lock', key });
      this.held.set(key, now);
    }
    const extras = this.extrasSignature();
    const extrasChanged = extras !== this.extras;
    this.extras = extras;
    if (diff.snapshot || extrasChanged) {
      void this.sendSnapshot();
      return;
    }
    if (diff.ops.length) this.send({ type: 'patch', ops: diff.ops });
    this.rebase(extras);
    this.presence.moved();
  }

  private async sendSnapshot(): Promise<void> {
    const doc = this.session.doc;
    if (!doc || this.snapshotting) return;
    this.snapshotting = true;
    try {
      this.ensureKeys(this.session.editor);
      this.rebase();
      this.send({ type: 'snapshot', docx: await blobBase64(await doc.save()) });
    } finally {
      this.snapshotting = false;
    }
  }

  /**
   * What a paragraph op cannot carry: styles and lists, comments, signature fields, headers, footers,
   * notes and the section. A change to any of them is shared as a whole copy.
   */
  private extras = '';
  /** Body typing does not touch headers, notes, or comments; skip rebuilding the signature until one of them changes. */
  private extrasSigCache: {
    defsVersion: number;
    sect: object | null;
    comments: unknown;
    fields: unknown;
    signers: unknown;
    headers: unknown;
    notes: unknown;
    sig: string;
  } | null = null;

  private extrasSignature(): string {
    const doc = this.session.doc;
    const editor = this.session.editor;
    if (!doc) return '';
    const hit = this.extrasSigCache;
    const bodyStory = editor?.story == null;
    const headersClean = ![...doc.headers.values()].some(h => h.dirty);
    if (
      hit &&
      bodyStory &&
      headersClean &&
      hit.defsVersion === doc.defsVersion &&
      hit.sect === doc.finalSectPr &&
      hit.comments === doc.comments &&
      hit.fields === doc.signatureFields &&
      hit.signers === doc.signers &&
      hit.headers === doc.headers &&
      hit.notes === doc.notes
    )
      return hit.sig;
    const revs = (blocks: Block[]) => [...walkParagraphs(blocks)].map(p => p.rev).join(',');
    const sig = JSON.stringify([
      doc.defsVersion,
      identity(doc.finalSectPr),
      doc.comments.map(c => [c.id, c.text, c.done, c.parent]),
      doc.signatureFields,
      doc.signers,
      [...doc.headers.values()].map(h => revs(h.blocks)),
      [...doc.notes.values()].map(n => revs(n.blocks)),
    ]);
    this.extrasSigCache = {
      defsVersion: doc.defsVersion,
      sect: doc.finalSectPr,
      comments: doc.comments,
      fields: doc.signatureFields,
      signers: doc.signers,
      headers: doc.headers,
      notes: doc.notes,
      sig,
    };
    return sig;
  }

  // ---- receiving ----

  private applyOps(ops: BlockOp[]): void {
    const editor = this.session.editor;
    if (!editor || !ops.length) return;
    this.applying = true;
    try {
      editor.applyRemote(ops);
      this.ensureKeys(editor);
    } finally {
      this.applying = false;
    }
    this.rebase();
    this.repaint();
  }

  private async replace(docx: string): Promise<void> {
    if (!this.reload) return;
    this.applying = true;
    try {
      await this.reload(base64Bytes(docx));
      this.session.editor?.resetHistory();
    } finally {
      this.applying = false;
    }
    this.attached();
  }

  /** `extras` is the extras signature when the caller has just computed it for the same document state. */
  private rebase(extras?: string): void {
    const doc = this.session.doc;
    if (!doc || !this.engine) return;
    this.base = this.engine.blockState(doc.body);
    this.extras = extras ?? this.extrasSignature();
  }

  private ensureKeys(editor: Editor | null): void {
    if (!editor) return;
    editor.ensureBlockKeys();
    this.keysEpoch++;
  }

  /**
   * The top-level blocks with their keys, and which block holds each paragraph. Valid while the body,
   * the editor's change count and the key epoch are the same.
   */
  private blockIndex(editor: Editor, body: Block[], engine: CollabEngine): BlockIndex {
    const i = this.index;
    if (i && i.body === body && i.changes === editor.changes && i.epoch === this.keysEpoch) return i;
    const keys: (string | null)[] = [];
    const at = new Map<number, number>();
    body.forEach((b, n) => {
      keys.push(engine.blockKey(b));
      if (b.type === 'p') at.set(b.id, n);
      else if (b.type === 'tbl') for (const p of walkParagraphs([b])) at.set(p.id, n);
    });
    this.index = { body, changes: editor.changes, epoch: this.keysEpoch, keys, at };
    return this.index;
  }

  // ---- locks ----

  private mayEdit(from: number, to: number): boolean {
    const { editor, doc } = this.session;
    if (!this.engine || !editor || !doc || editor.story !== null) return true;
    const locks = this.locks();
    const me = this.me();
    const { keys, at } = this.blockIndex(editor, doc.body, this.engine);
    const first = at.get(from);
    if (first === undefined) return true;
    const end = at.get(to);
    const last = end !== undefined && end >= first ? end : keys.length - 1;
    for (let n = first; n <= last; n++) {
      const k = keys[n];
      if (k && locks[k] && locks[k] !== me) return false;
    }
    return true;
  }

  private setLocks(locks: Record<string, string>): void {
    const before = this.locks();
    this.locks.set(locks ?? {});
    this.events?.locksChanged(before, this.locks(), this.me());
    for (const key of [...this.held.keys()])
      if (this.locks()[key] && this.locks()[key] !== this.me()) this.held.delete(key);
    this.updateEditingHere(this.currentKey());
    this.paint();
  }

  /** Lets go of blocks the caret left a moment ago, or that nobody typed in for a while. */
  private sweep(): void {
    if (!this.held.size) return;
    const now = Date.now();
    const caret = this.currentKey();
    for (const [key, at] of [...this.held]) {
      if ((key !== caret && now - at > RELEASE_AFTER) || now - at > IDLE) {
        this.held.delete(key);
        if (this.locks()[key] === this.me()) this.send({ type: 'unlock', key });
      }
    }
  }

  private currentKey(): string | null {
    const { editor, doc } = this.session;
    if (!this.engine || !editor || !doc || editor.story !== null) return null;
    const { keys, at } = this.blockIndex(editor, doc.body, this.engine);
    const n = at.get(editor.sel.focus.pid);
    return n === undefined ? null : keys[n];
  }

  private updateEditingHere(key: string | null): void {
    const holder = key ? this.locks()[key] : null;
    this.editingHere.set(
      holder && holder !== this.me() ? (this.users().find(u => u.id === holder) ?? null) : null
    );
  }

  private setUsers(users: ServerUser[]): void {
    const before = this.users();
    this.users.set(
      (users ?? []).map(u => ({ id: u.id, name: u.name, caret: u.caret, slot: colorSlot(u.id) }))
    );
    this.events?.usersChanged(before, this.users(), this.me());
    this.follow.usersChanged(before);
    this.presence.usersChanged();
  }

  private reveal(caret: string): void {
    const { view, doc, editor } = this.session;
    if (view && doc && editor && this.engine)
      revealBlock(view, doc.body, this.blockIndex(editor, doc.body, this.engine).keys, caret);
  }

  /** Shades the blocks others are editing and draws their carets, each in its person's colour. */
  repaint(): void {
    this.paint();
    this.presence.paint();
  }

  private indexNow(): BlockIndex | null {
    const { editor, doc } = this.session;
    return editor && doc && this.engine ? this.blockIndex(editor, doc.body, this.engine) : null;
  }

  private paint(): void {
    const { view, doc, editor } = this.session;
    if (!view || !doc || !editor || !this.engine) return;
    const locks = this.locks();
    const me = this.me();
    const othersHold = Object.values(locks).some(holder => holder && holder !== me);
    if (!othersHold && !this.painted) return;
    const keys = othersHold ? this.blockIndex(editor, doc.body, this.engine).keys : [];
    const bySlot = lockRanges(doc.body, keys, locks, me);
    for (let slot = 1; slot <= COLOR_SLOTS; slot++)
      view.highlight(bySlot.get(slot) ?? [], `dx-lock dx-lock-${slot}`);
    this.painted = bySlot.size > 0;
  }

  private reset(): void {
    this.connected.set(false);
    this.me.set(null);
    this.users.set([]);
    this.locks.set({});
    this.editingHere.set(null);
    this.follow.stop();
    this.held.clear();
    this.caretKey = null;
    this.presence.reset();
  }
}

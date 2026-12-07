import { computed, effect, inject, Injectable, signal } from '@angular/core';
import type { Editor } from '../../../engine/editor';
import { Pos } from '../../../engine/model';
import {
  formSpans,
  permMarkers,
  PermRange,
  permRanges,
  rangeFor,
  Span,
} from '../../../engine/permissions';
import {
  protectionElement,
  ProtectionKind,
  rangesApply,
  stoppedElement,
} from '../../../engine/protection';
import { attr, W_NS } from '../../../engine/xml';
import { EditorMode } from '../../enums/editor-mode.enum';
import { ScheduleSlot } from '../../utils/schedule.util';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { LocalRoleProvider } from '../roles/local-role-provider.service';
import { ROLE_PROVIDER } from '../roles/role-provider.token';
import { ClauseLockService } from '../clause-lock/clause-lock.service';
import type { BodyCache } from './models/protection.model';

/** The mode each Word restriction locks the editor into. */
const MODE_OF: Record<ProtectionKind, EditorMode | null> = {
  none: null,
  readOnly: EditorMode.View,
  comments: EditorMode.Comment,
  trackedChanges: EditorMode.Suggest,
  forms: EditorMode.Edit,
};
const ALL_MODES: readonly EditorMode[] = Object.values(EditorMode);
/** Largest id Word gives an editable range. */
const MAX_RANGE_ID = 0x7fffffff;

function cachedFor<T>(cache: BodyCache<T> | null, editor: Editor): T | null {
  return cache && cache.editor === editor && cache.body === editor.doc.body && cache.changes === editor.changes
    ? cache.value
    : null;
}

/**
 * Restrict editing, as Word does it: the document's w:documentProtection locks the mode, editable
 * ranges (w:permStart/w:permEnd) open parts of the text to named people or groups, and a password
 * guards stopping it. The person and the modes they may use come from the role provider.
 */
@Injectable()
export class ProtectionService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly roles = inject(ROLE_PROVIDER, { optional: true }) ?? inject(LocalRoleProvider);
  private readonly paintSlot = new ScheduleSlot();
  private readonly locks = inject(ClauseLockService);
  private rangeCache: BodyCache<PermRange[]> | null = null;
  private formCache: BodyCache<Span[]> | null = null;
  private mineCache: { all: PermRange[]; user: string | null; groups: string; mine: PermRange[] } | null = null;
  /** The last repaint shaded some ranges, so one with nothing to shade must clear them. */
  private permPainted = false;

  /** The protection as last read from the document. */
  readonly kind = signal<ProtectionKind>(ProtectionKind.None);
  readonly enforced = signal(false);
  readonly hasPassword = signal(false);
  /** Modes the role provider allows on the open document. */
  readonly roleModes = signal<readonly EditorMode[]>(ALL_MODES);
  /** Shade the ranges this person may edit, like Word's "Highlight the regions I can edit". */
  readonly highlight = signal(true);
  readonly dialogOpen = signal(false);
  readonly lockedMode = computed(() => (this.enforced() ? MODE_OF[this.kind()] : null));
  /** The mode the editor must be in now, if any: the protection's, or the first the roles allow. */
  readonly requiredMode = computed(() => {
    const locked = this.lockedMode();
    if (locked) return locked;
    return this.roleModes().includes(this.session.mode())
      ? null
      : (this.roleModes()[0] ?? EditorMode.View);
  });

  constructor() {
    effect(() => {
      this.session.author();
      this.enforced();
      this.highlight();
      this.session.viewRef();
      this.repaint();
    });
  }

  /** The mode a document opens in: the protection's, the one asked for, or the first the role allows. */
  startMode(wanted: EditorMode): EditorMode {
    return (
      this.lockedMode() ??
      (this.roleModes().includes(wanted) ? wanted : (this.roleModes()[0] ?? EditorMode.View))
    );
  }

  modeAllowed(mode: EditorMode): boolean {
    const locked = this.lockedMode();
    return locked ? locked === mode : this.roleModes().includes(mode);
  }

  /** True, with a notice, when the mode switch is locked against this mode. */
  refuseMode(mode: EditorMode): boolean {
    if (this.modeAllowed(mode)) return false;
    this.feedback.info(
      this.lockedMode() ? 'WORD_EDITOR_MSG_MODE_LOCKED' : 'WORD_EDITOR_MSG_MODE_NOT_ALLOWED'
    );
    return true;
  }

  /** Picks the signed-in person (or role provider) before the engine is created. */
  applyAuthorFromRoles(): void {
    const user = this.roles.currentUser().trim();
    if (!user) return;
    this.session.addUser(user);
    this.session.author.set(user);
    if (this.session.editor) this.session.editor.author = user;
  }

  /** Reads the protection of a newly opened document and asks the role provider about it. */
  async attach(name: string): Promise<void> {
    const view = this.session.view;
    if (view) view.gate = (a, b) => this.gate(a, b);
    this.applyAuthorFromRoles();
    this.sync();
    try {
      const modes = await this.roles.allowedModes({ name });
      this.roleModes.set(modes.length ? modes : [EditorMode.View]);
    } catch {
      // Without an answer the document opens read only.
      this.roleModes.set([EditorMode.View]);
    }
  }

  /** Copies the document's protection into the signals. */
  sync(): void {
    const p = this.session.doc?.protection ?? null;
    this.kind.set(p?.kind ?? ProtectionKind.None);
    this.enforced.set(!!p?.enforced && p.kind !== ProtectionKind.None);
    this.hasPassword.set(!!p?.hasPassword);
    this.repaint();
  }

  // ---- what may change ----

  /** Whether text between two positions may change: true, false, or null to follow the mode. */
  gate(a: Pos, b: Pos): boolean | null {
    if (this.session.locked()) return false;
    const locked = this.locks.gate(a, b);
    if (locked === false) return false;
    const p = this.session.doc?.protection;
    const ed = this.session.editor;
    if (
      !p?.enforced ||
      !ed ||
      p.kind === ProtectionKind.None ||
      p.kind === ProtectionKind.TrackedChanges
    )
      return locked;
    if (ed.story) return false;
    const spans: Span[] = p.kind === ProtectionKind.Forms ? this.formSpans(ed) : this.myRanges();
    return spans.some(s => ed.compare(s.from, a) <= 0 && ed.compare(b, s.to) <= 0);
  }

  private formSpans(ed: Editor): Span[] {
    const hit = cachedFor(this.formCache, ed);
    if (hit) return hit;
    const value = formSpans(ed.paragraphs());
    this.formCache = { editor: ed, body: ed.doc.body, changes: ed.changes, value };
    return value;
  }

  /** Editable ranges open to the current person. */
  myRanges(): PermRange[] {
    if (!this.session.doc) return [];
    const all = this.allRanges();
    const user = this.roles.currentUser();
    const groups = this.roles.groups();
    const key = groups.join('\n');
    const c = this.mineCache;
    if (c && c.all === all && c.user === user && c.groups === key) return c.mine;
    const mine = all.filter(r => rangeFor(r, user, groups));
    this.mineCache = { all, user, groups: key, mine };
    return mine;
  }

  /** Every editable range of the document. Shared until the next change: callers must not mutate it. */
  allRanges(): PermRange[] {
    const { doc, editor } = this.session;
    if (!doc) return [];
    if (!editor || editor.doc !== doc) return permRanges(doc.body);
    const hit = cachedFor(this.rangeCache, editor);
    if (hit) return hit;
    const value = permRanges(doc.body);
    this.rangeCache = { editor, body: doc.body, changes: editor.changes, value };
    return value;
  }

  /** Shades the ranges this person may edit while the protection that uses them is enforced. */
  repaint(): void {
    this.paintSlot.frame(() => {
      const view = this.session.view;
      if (!view) return;
      const on = this.highlight() && rangesApply(this.session.doc?.protection ?? null);
      const ranges = on ? this.myRanges() : [];
      if (!ranges.length && !this.permPainted) return;
      view.highlight(ranges, 'dx-perm');
      this.permPainted = ranges.length > 0;
    });
    this.locks.repaint();
  }

  // ---- starting and stopping ----

  /** Starts enforcing a restriction, with a password when one is given. */
  async start(kind: ProtectionKind, password: string): Promise<void> {
    const { doc, editor } = this.session;
    if (!doc || !editor) return;
    const { passwordAttributes } = await import('../../../engine/crypto/protection-lock');
    const hash = await passwordAttributes(password);
    editor.recordChange();
    doc.setProtection(protectionElement(kind, true, hash));
    // Word records every change while tracked-changes protection is on.
    if (kind === ProtectionKind.TrackedChanges) editor.setTracking(true);
    this.sync();
    this.session.syncDocument();
    this.feedback.info('WORD_EDITOR_MSG_PROTECTION_ON');
  }

  /** Stops the protection; false when the password is wrong. */
  async stop(password: string): Promise<boolean> {
    const { doc, editor } = this.session;
    const p = doc?.protection;
    if (!doc || !editor || !p) return false;
    if (p.hasPassword) {
      const { checkPassword } = await import('../../../engine/crypto/protection-lock');
      let ok = false;
      try {
        ok = await checkPassword(p, password);
      } catch {
        this.feedback.info('WORD_EDITOR_MSG_PROTECTION_HASH_UNSUPPORTED');
        return false;
      }
      if (!ok) return false;
    }
    editor.recordChange();
    doc.setProtection(stoppedElement(p));
    this.sync();
    this.session.syncDocument();
    this.feedback.info('WORD_EDITOR_MSG_PROTECTION_OFF');
    return true;
  }

  // ---- exceptions ----

  /** Makes the selection editable for each person or group given. */
  addException(who: { editor?: string; group?: string }[]): boolean {
    const ed = this.session.editor;
    if (!ed || ed.story || ed.collapsed || !who.length) {
      this.feedback.info('WORD_EDITOR_MSG_SELECT_FOR_EXCEPTION');
      return false;
    }
    const [a, b] = ed.ordered();
    const used = new Set(this.allRanges().map(r => r.id));
    for (const w of who) {
      let id = '';
      do id = String(1 + Math.floor(Math.random() * MAX_RANGE_ID));
      while (used.has(id));
      used.add(id);
      const [start, end] = permMarkers(id, w);
      ed.wrapRange(a, b, start, end);
    }
    this.repaint();
    return true;
  }

  /** Removes the editable ranges that touch the selection. */
  removeExceptions(): number {
    const ed = this.session.editor;
    if (!ed || ed.story) return 0;
    const [a, b] = ed.ordered();
    const ids = new Set(
      this.allRanges()
        .filter(r => ed.compare(r.from, b) <= 0 && ed.compare(a, r.to) <= 0)
        .map(r => r.id)
    );
    if (!ids.size) return 0;
    ed.removeMarkers(
      el =>
        el.namespaceURI === W_NS &&
        (el.localName === 'permStart' || el.localName === 'permEnd') &&
        ids.has(attr(el, 'id') ?? '')
    );
    this.repaint();
    return ids.size;
  }

  // ---- roles written into the file ----

  /**
   * When the person's role keeps them out of editing, the file is saved with the matching Word
   * restriction (tracked changes, comments or read only), so Word and other editors enforce it
   * too. Approving has no Word equivalent, so a role that may approve writes nothing.
   */
  beforeSave(): void {
    const doc = this.session.doc;
    const modes = this.roleModes();
    if (
      !doc ||
      doc.protection?.enforced ||
      modes.includes(EditorMode.Edit) ||
      modes.includes(EditorMode.Approve)
    )
      return;
    const kind: ProtectionKind = modes.includes(EditorMode.Suggest)
      ? ProtectionKind.TrackedChanges
      : modes.includes(EditorMode.Comment)
        ? ProtectionKind.Comments
        : ProtectionKind.ReadOnly;
    doc.setProtection(protectionElement(kind, true, {}));
    if (kind === ProtectionKind.TrackedChanges) doc.setTracking(true);
    this.sync();
  }
}

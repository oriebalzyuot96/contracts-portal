import { computed, Injectable, signal } from '@angular/core';
import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { fieldKey } from '../../shared/helper/field-key';
import { generateUUID } from '../../../../shared/utils/uuid';
import { findFreeSpot, findFreeSpotStrict, rectOf } from '../../pdf-geometry';
import { PdfRect } from '../../models/geometry-pdf-rect.model';
import type { PageSizeOf, FieldChange } from '../../types/pdf-field-store.types';
import { HostHistory, isMembership, putsBack, replayable } from './pdf-host-history';
import { type HistoryStep } from '../../types/field-store-history-step.types';
import { type HostHistoryHandlers } from '../../models/field-store-host-history-handlers.model';
import { type MembershipStep } from '../../models/field-store-membership-step.model';
import { centredOn, lacksPosition } from '../../pdf-field-anchor';
import { type AnchorOf } from '../../types/field-anchor-anchor-of.types';

const HISTORY_LIMIT = 100;
const CLONE_OFFSET = 14;
/** Edits of one kind made this close together (a held arrow key) are one undo step. */
const MERGE_WINDOW_MS = 600;

export { fieldKey };

/**
 * One list of fields; pages read their own slice from `byPage`, so bulk edits are one update.
 *
 * Undo and redo cover the edits made in the editor itself (moving, resizing, nudging: `patch`).
 * Fields the host screen adds or deletes for a gesture in the editor (Delete, Duplicate, accepted
 * suggestions) are steps too, undone through the screen's handlers, and so is a default value the
 * screen sets on a field already here. Other adds, replacements and removals are not undone here;
 * a step whose field is gone is skipped.
 */
@Injectable()
export class PdfFieldStore {
  readonly fields = signal<readonly FieldInterfaceNew[]>([]);
  /** The primary selected field: what the properties panel and the keyboard act on. */
  readonly selectedId = signal<string | null>(null);
  private readonly extra = signal<{ anchor: string; ids: ReadonlySet<string> } | null>(null);
  /** Every selected field: the primary one plus those added with Shift or Ctrl, or a marquee. */
  readonly selectedIds = computed<ReadonlySet<string>>(() => {
    const primary = this.selectedId();
    if (primary === null) return new Set();
    const extra = this.extra();
    return new Set([primary, ...(extra?.anchor === primary ? extra.ids : [])]);
  });
  readonly selectedFields = computed(() => {
    const ids = this.selectedIds();
    return this.fields().filter(field => ids.has(fieldKey(field)));
  });
  readonly focusedId = signal<string | null>(null);
  /** The field last copied; pasted fields are new copies of it. */
  readonly clipboard = signal<FieldInterfaceNew | null>(null);

  private lastMerge: { at: number; key: string } | null = null;
  private readonly past = signal<readonly HistoryStep[]>([]);
  private readonly future = signal<readonly HistoryStep[]>([]);
  private readonly hostHistory = new HostHistory();
  /** The last undo or redo went to the screen, which saves its own change. */
  lastStepHosted = false;
  readonly canUndo = computed(() => this.past().length > 0);
  readonly canRedo = computed(() => this.future().length > 0);

  private previousByPage = new Map<number, FieldInterfaceNew[]>();

  /**
   * A page whose fields are the same objects as before keeps its array, so the layers of pages
   * that did not change see no new input when a field on another page is edited.
   */
  readonly byPage = computed(() => {
    const map = new Map<number, FieldInterfaceNew[]>();
    for (const field of this.fields()) {
      const page = field.page ?? 0;
      const list = map.get(page);
      if (list) list.push(field);
      else map.set(page, [field]);
    }
    for (const [page, list] of map) {
      const before = this.previousByPage.get(page);
      if (before && before.length === list.length && before.every((f, i) => f === list[i])) {
        map.set(page, before);
      }
    }
    this.previousByPage = map;
    return map;
  });

  readonly byId = computed(
    () => new Map(this.fields().map(field => [fieldKey(field), field] as const))
  );

  readonly selected = computed(() => {
    const id = this.selectedId();
    return id === null ? undefined : this.byId().get(id);
  });

  /** `anchorOf` places fields that come without a position, such as palette clicks, in view. */
  load(fields: readonly FieldInterfaceNew[], pageSize: PageSizeOf, anchorOf?: AnchorOf): void {
    const before = this.fields();
    const anchored = anchorOf ? fields.map(field => this.anchored(field, anchorOf)) : fields;
    this.fields.set(this.placed(anchored, [], pageSize, field => field.positionSet !== true));
    this.settleHistory(before, true);
    this.pruneSelection();
  }

  /** The editor is about to ask the screen to add fields, or to delete `ids`; what follows is one step. */
  expectHostAdd = (): void => this.hostHistory.expectAdd();
  expectHostRemove = (ids: Iterable<string>): void => this.hostHistory.expectRemove(ids);

  private settleHistory(before: readonly FieldInterfaceNew[], clearsOnOther: boolean): void {
    const args = [before, this.fields(), this.past(), this.future(), clearsOnOther] as const;
    const next = this.hostHistory.settleStacks(...args, HISTORY_LIMIT);
    if (!next) return;
    this.past.set(next.past);
    this.future.set(next.future);
  }

  /** Adds or replaces the given fields in one list update, each at its nearest free spot. */
  add(fields: readonly FieldInterfaceNew[], pageSize: PageSizeOf, anchorOf?: AnchorOf): void {
    const anchored = anchorOf ? fields.map(field => this.anchored(field, anchorOf)) : fields;
    const before = this.fields();
    const placed = this.placed(anchored, this.others(fields), pageSize, () => true).map(field => ({
      ...field,
      positionSet: true,
      isDragAndDrop: false,
    }));
    this.fields.set(this.merge(placed));
    this.settleHistory(before, false);
    this.recordDefaultValueChanges(before);
  }

  /**
   * The screen set a new default value on fields that were already here: one undo step that puts
   * the old values back, so undo reverts the value and not the add. Nothing is recorded when the
   * same update also brought in new fields.
   */
  private recordDefaultValueChanges(before: readonly FieldInterfaceNew[]): void {
    const was = new Map(before.map(field => [fieldKey(field), field] as const));
    const step: FieldChange[] = [];
    for (const field of this.fields()) {
      const old = was.get(fieldKey(field));
      if (!old) return;
      if ((old.defaultValue ?? '') !== (field.defaultValue ?? '')) {
        step.push({
          id: fieldKey(field),
          before: { defaultValue: old.defaultValue },
          after: { defaultValue: field.defaultValue },
        });
      }
    }
    if (!step.length) return;
    this.past.set([...this.past(), step].slice(-HISTORY_LIMIT));
    this.future.set([]);
  }

  /** Replaces fields by id; a field that is not in the list is added. */
  replace(
    fields: readonly FieldInterfaceNew[],
    pageSize: PageSizeOf,
    resolveCollisions: boolean
  ): void {
    const before = this.fields();
    const placed = resolveCollisions
      ? this.placed(fields, this.others(fields), pageSize, () => true)
      : fields;
    this.fields.set(this.merge(placed.map(field => ({ ...field, positionSet: true }))));
    this.recordDefaultValueChanges(before);
  }

  /** Selects only this field. */
  select(id: string | null): void {
    this.selectedId.set(id);
    this.extra.set(null);
  }

  /** Adds the field to the selection, or takes it out when it is already selected. */
  toggleSelected(id: string): void {
    const ids = new Set(this.selectedIds());
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    this.selectMany([...ids], id);
  }

  /** Selects exactly these fields; `primary` (default: the first) is the one the panel shows. */
  selectMany(ids: readonly string[], primary: string | undefined = ids[0]): void {
    const rest = ids.filter(id => id !== primary);
    const first = ids.includes(primary ?? '') ? (primary as string) : (rest.shift() ?? null);
    this.selectedId.set(first);
    this.extra.set(first === null ? null : { anchor: first, ids: new Set(rest) });
  }

  /** An edit made in the editor: changes one field and records it as one undo step. */
  patch(id: string, change: Partial<FieldInterfaceNew>): void {
    this.patchMany([{ id, change }]);
  }

  /** The same kind of edit on several fields at once: one undo step for the whole group. */
  patchMany(
    edits: readonly { id: string; change: Partial<FieldInterfaceNew> }[],
    options: { merge?: boolean } = {}
  ): void {
    const step: FieldChange[] = [];
    for (const { id, change } of edits) {
      const current = this.byId().get(id);
      if (!current) continue;
      const before: Partial<FieldInterfaceNew> = {};
      for (const key of Object.keys(change) as (keyof FieldInterfaceNew)[]) {
        (before as Record<string, unknown>)[key] = current[key];
      }
      step.push({ id, before, after: change });
    }
    if (!step.length) return;
    const key = step.map(change => change.id + Object.keys(change.after).join()).join('|');
    const now = Date.now();
    const last = this.past()[this.past().length - 1];
    if (
      options.merge &&
      last &&
      !isMembership(last) &&
      this.lastMerge?.key === key &&
      now - this.lastMerge.at < MERGE_WINDOW_MS
    ) {
      const merged = last.map((change, i) => ({ ...change, after: step[i].after }));
      this.past.set([...this.past().slice(0, -1), merged]);
    } else {
      this.past.set([...this.past(), step].slice(-HISTORY_LIMIT));
    }
    this.lastMerge = options.merge ? { at: now, key } : null;
    this.future.set([]);
    this.applyAll(step.map(change => [change.id, change.after]));
  }

  /** Puts a copy of the field on the editor's clipboard; false when there is no such field. */
  copy(id: string): boolean {
    const field = this.byId().get(id);
    if (!field) return false;
    this.clipboard.set(field);
    return true;
  }

  /**
   * Adds a copy of `source` on `page`, near `at` (or where it is now), at the nearest free spot,
   * as a new field the host picks up on save. Like other adds it is not part of undo.
   */
  clone(
    source: FieldInterfaceNew,
    page: number,
    pageSize: PageSizeOf,
    at?: { x: number; y: number }
  ): FieldInterfaceNew {
    return this.cloneAll([{ source, page, at }], pageSize)[0];
  }

  /**
   * Many copies in one list update (repeating a field on thousands of pages), each at the nearest
   * free spot on its page, copies made earlier in the same call included.
   */
  cloneAll(
    copies: readonly { source: FieldInterfaceNew; page: number; at?: { x: number; y: number } }[],
    pageSize: PageSizeOf
  ): FieldInterfaceNew[] {
    const byPage = this.byPage();
    const taken = new Map<number, PdfRect[]>();
    const added = copies.map(({ source, page, at }) => {
      let others = taken.get(page);
      if (!others) {
        others = (byPage.get(page) ?? []).map(rectOf);
        taken.set(page, others);
      }
      const size = rectOf(source);
      const start = at ?? { x: size.x + CLONE_OFFSET, y: size.y + CLONE_OFFSET };
      const spot = findFreeSpot({ ...size, x: start.x, y: start.y }, others, pageSize(page));
      others.push(spot);
      const copy = {
        ...source,
        id: generateUUID(),
        pageLocationUuId: generateUUID(),
        page,
        position: { x: spot.x, y: spot.y },
        positionSet: true,
        isDragAndDrop: false,
        isMoving: false,
        value: source.defaultValue ?? null,
      } as FieldInterfaceNew;
      delete (copy as { uuId?: string }).uuId;
      return copy;
    });
    if (added.length) this.fields.set([...this.fields(), ...added]);
    return added;
  }

  /** A copy of the field on the clipboard; null when it is empty. */
  paste(
    page: number,
    pageSize: PageSizeOf,
    at?: { x: number; y: number },
    onlyIfFree = false
  ): FieldInterfaceNew | null {
    const source = this.clipboard();
    if (!source) return null;
    if (!onlyIfFree) return this.clone(source, page, pageSize, at);
    const spot = this.freeSpotFor(source, page, pageSize, at);
    return spot ? this.clone(source, page, pageSize, spot) : null;
  }

  /** Where a copy of the field would go on the page without covering a field; null when there is none. */
  freeSpotFor(
    source: FieldInterfaceNew,
    page: number,
    pageSize: PageSizeOf,
    at?: { x: number; y: number }
  ): PdfRect | null {
    const size = rectOf(source);
    const start = at ?? { x: size.x + CLONE_OFFSET, y: size.y + CLONE_OFFSET };
    const others = (this.byPage().get(page) ?? []).map(rectOf);
    return findFreeSpotStrict({ ...size, x: start.x, y: start.y }, others, pageSize(page));
  }

  /**
   * Moves a field to another page, to the nearest free spot around `rect`, as one undo step (page
   * and position together). Returns the spot, or null when the field is gone.
   */
  moveToPage(id: string, page: number, rect: PdfRect, pageSize: PageSizeOf): PdfRect | null {
    return this.moveManyToPage([{ id, rect }], page, pageSize)[0] ?? null;
  }

  /**
   * Moves fields to another page together (a dragged selection), each to the nearest free spot
   * around its rect without landing on the page's fields or on each other, as one undo step.
   * Returns the spots of the fields that still exist, in order.
   */
  moveManyToPage(
    moves: readonly { id: string; rect: PdfRect }[],
    page: number,
    pageSize: PageSizeOf
  ): PdfRect[] {
    const ids = new Set(moves.map(move => move.id));
    const taken = (this.byPage().get(page) ?? [])
      .filter(other => !ids.has(fieldKey(other)))
      .map(rectOf);
    const size = pageSize(page);
    const edits: { id: string; change: Partial<FieldInterfaceNew> }[] = [];
    const spots: PdfRect[] = [];
    for (const { id, rect } of moves) {
      const field = this.byId().get(id);
      if (!field) continue;
      const spot = findFreeSpot(rect, taken, size);
      taken.push(spot);
      spots.push(spot);
      edits.push({
        id,
        change: {
          page,
          position: { x: spot.x, y: spot.y },
          isMoving: false,
          skipCollisionResolution: false,
        },
      });
    }
    this.patchMany(edits);
    return spots;
  }

  remove(ids: Iterable<string>): void {
    const set = new Set([...ids].map(String));
    if (!set.size) return;
    const matches = (field: FieldInterfaceNew): boolean =>
      set.has(String(field.id)) || set.has(String((field as { uuId?: string }).uuId ?? ''));
    const next = this.fields().filter(field => !matches(field));
    if (next.length === this.fields().length) return;
    const before = this.fields();
    this.fields.set(next);
    this.settleHistory(before, false);
    this.pruneSelection();
  }

  /** Forgets every undo and redo step; the fields stay as they are. */
  clearHistory(): void {
    this.past.set([]);
    this.future.set([]);
  }

  clear(): void {
    this.fields.set([]);
    this.clearHistory();
    this.select(null);
    this.focusedId.set(null);
    this.clipboard.set(null);
  }

  /**
   * Takes back the last edit whose field is still here; false when there is none. Fields the
   * screen added or deleted are taken back through `host` when one is given; without it the
   * store puts those fields back itself.
   */
  undo(host?: HostHistoryHandlers): boolean {
    this.lastStepHosted = false;
    if (this.hostHistory.restoring()) return false;
    let past = this.past();
    while (past.length) {
      const step = past[past.length - 1];
      if (isMembership(step)) {
        if (replayable(step, 'past', this.isHere)) {
          if (host) this.replay(step, 'past', host);
          else this.replayLocal(step, 'past');
          return true;
        }
        past = past.slice(0, -1);
        this.past.set(past);
        continue;
      }
      past = past.slice(0, -1);
      const alive = step.filter(change => this.byId().has(change.id));
      if (!alive.length) continue;
      this.past.set(past);
      this.future.set([step, ...this.future()]);
      this.applyAll(alive.map(change => [change.id, change.before]));
      return true;
    }
    this.past.set([]);
    return false;
  }

  /** Makes the last undone edit again; false when there is none. */
  redo(host?: HostHistoryHandlers): boolean {
    this.lastStepHosted = false;
    if (this.hostHistory.restoring()) return false;
    let future = this.future();
    while (future.length) {
      const [step, ...rest] = future;
      if (isMembership(step)) {
        if (replayable(step, 'future', this.isHere)) {
          if (host) this.replay(step, 'future', host);
          else this.replayLocal(step, 'future');
          return true;
        }
        future = rest;
        this.future.set(future);
        continue;
      }
      future = rest;
      const alive = step.filter(change => this.byId().has(change.id));
      if (!alive.length) continue;
      this.future.set(future);
      this.past.set([...this.past(), step]);
      this.applyAll(alive.map(change => [change.id, change.after]));
      return true;
    }
    this.future.set([]);
    return false;
  }

  private readonly isHere = (field: FieldInterfaceNew): boolean => this.byId().has(fieldKey(field));

  private replay(step: MembershipStep, from: 'past' | 'future', host: HostHistoryHandlers): void {
    this.lastStepHosted = true;
    this.hostHistory.replay(step, from);
    if (putsBack(step, from)) host.restore(step.fields);
    else host.remove(step.fields.filter(this.isHere).map(fieldKey));
  }

  /** Puts a membership step back without a screen: the editor owns these fields. */
  private replayLocal(step: MembershipStep, from: 'past' | 'future'): void {
    this.lastStepHosted = false;
    this.hostHistory.replay(step, from);
    const before = this.fields();
    if (putsBack(step, from)) {
      this.fields.set(this.merge(step.fields.map(field => ({ ...field, positionSet: true }))));
    } else {
      const ids = new Set(step.fields.map(fieldKey));
      this.fields.set(this.fields().filter(field => !ids.has(fieldKey(field))));
    }
    this.settleHistory(before, false);
    this.pruneSelection();
  }

  private applyAll(changes: readonly (readonly [string, Partial<FieldInterfaceNew>])[]): void {
    const byId = new Map(changes);
    this.fields.set(
      this.fields().map(field => {
        const change = byId.get(fieldKey(field));
        return change ? { ...field, ...change } : field;
      })
    );
  }

  private others(fields: readonly FieldInterfaceNew[]): readonly FieldInterfaceNew[] {
    const ids = new Set(fields.map(fieldKey));
    return this.fields().filter(field => !ids.has(fieldKey(field)));
  }

  private merge(updates: readonly FieldInterfaceNew[]): FieldInterfaceNew[] {
    const incoming = new Map(updates.map(field => [fieldKey(field), field]));
    const merged = this.fields().map(field => {
      const key = fieldKey(field);
      const replacement = incoming.get(key);
      if (!replacement) return field;
      incoming.delete(key);
      return replacement;
    });
    return [...merged, ...incoming.values()];
  }

  private anchored(field: FieldInterfaceNew, anchorOf: AnchorOf): FieldInterfaceNew {
    if (!lacksPosition(field)) return field;
    const anchor = anchorOf(field.page ?? 0);
    return anchor ? centredOn(field, anchor) : field;
  }

  private placed(
    fields: readonly FieldInterfaceNew[],
    fixed: readonly FieldInterfaceNew[],
    pageSize: PageSizeOf,
    needsPlacing: (field: FieldInterfaceNew) => boolean
  ): FieldInterfaceNew[] {
    const obstacles = new Map<number, PdfRect[]>();
    const onPage = (page: number): PdfRect[] => {
      let list = obstacles.get(page);
      if (!list) {
        list = [];
        obstacles.set(page, list);
      }
      return list;
    };
    for (const field of fixed) onPage(field.page ?? 0).push(rectOf(field));

    return fields.map(raw => {
      const field = { ...raw, page: raw.page ?? 0 };
      const rect = rectOf(field);
      const others = onPage(field.page);
      if (!needsPlacing(field)) {
        others.push(rect);
        return field;
      }
      const spot = findFreeSpot(
        rect,
        field.skipCollisionResolution ? [] : others,
        pageSize(field.page)
      );
      others.push(spot);
      return {
        ...field,
        position: { x: spot.x, y: spot.y },
        size: { width: spot.width, height: spot.height },
        positionSet: true,
      };
    });
  }

  private pruneSelection(): void {
    const ids = this.byId();
    const selected = this.selectedId();
    if (selected !== null && !ids.has(selected)) this.select(null);
    const focused = this.focusedId();
    if (focused !== null && !ids.has(focused)) this.focusedId.set(null);
  }
}

import { DocxDocument } from './document';
import { Editor } from './editor';
import {
  Box,
  boundsOf,
  DEFAULT_FORMATTING,
  FieldType,
  findFreeSpot,
  newField,
  overlaps,
  SignatureField,
  Signer,
} from './fields';
import { AlignMode } from './field-store.enum';
import { RemovedKind } from './editor.enum';

export { AlignMode };

/** Operations on placed fields. Every change is one undo step in the document history. */
export class FieldStore {
  selection = new Set<string>();
  activeSigner = '';
  hidden = new Set<string>();
  clipboard: SignatureField[] = [];
  avoidOverlap = true;
  onChange: () => void = () => {};

  constructor(
    private doc: DocxDocument,
    private editor: Editor,
    private pageSize: (page: number) => { width: number; height: number },
    private pageCount: () => number
  ) {
    this.activeSigner = doc.signers[0].id;
  }

  get fields() {
    return this.doc.signatureFields;
  }
  get signers() {
    return this.doc.signers;
  }

  signer(id: string): Signer | undefined {
    return this.signers.find(s => s.id === id);
  }

  ordered() {
    return [...this.fields].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  }

  selected() {
    return this.fields.filter(f => this.selection.has(f.id));
  }

  private commit(next: SignatureField[], group = '') {
    this.editor.recordFields(group);
    this.doc.signatureFields = next;
    this.prune();
    this.onChange();
  }

  private prune() {
    const ids = new Set(this.fields.map(f => f.id));
    this.selection = new Set([...this.selection].filter(i => ids.has(i)));
  }

  private others(page: number, ignore: Set<string> = new Set()) {
    return this.fields.filter(f => f.page === page && !ignore.has(f.id));
  }

  /** The box moved to the nearest free spot, when overlap avoidance is on. */
  private free(f: SignatureField, others: Box[]): SignatureField | null {
    const size = this.pageSize(f.page);
    if (!this.avoidOverlap) return f;
    const spot = findFreeSpot(f, others, size.width, size.height);
    return spot ? { ...f, ...spot } : null;
  }

  /** Adds a field centred on (x, y); if its page is full, on the next page with room. */
  create(type: FieldType, page: number, x: number, y: number): SignatureField | null {
    const total = Math.max(this.pageCount(), page);
    const draft = newField(type, page, x, y, this.activeSigner, this.fields.length + 1);
    draft.x = Math.round(draft.x - draft.width / 2);
    draft.y = Math.round(draft.y - draft.height / 2);
    for (let i = 0; i < total; i++) {
      const target = ((page - 1 + i) % total) + 1;
      const placed = this.free({ ...draft, page: target }, this.others(target));
      if (placed) {
        this.selection = new Set([placed.id]);
        this.commit([...this.fields, placed]);
        return placed;
      }
    }
    return null;
  }

  update(
    ids: Iterable<string>,
    change: (f: SignatureField) => Partial<SignatureField>,
    group = ''
  ) {
    const set = new Set(ids);
    if (!set.size) return;
    this.commit(
      this.fields.map(f => (set.has(f.id) ? { ...f, ...change(f) } : f)),
      group
    );
  }

  /** Arrow-key move; refused when it would cover a neighbour. */
  nudge(dx: number, dy: number): boolean {
    const moving = this.selected().filter(f => !f.locked && !f.readOnly);
    if (!moving.length) return false;
    const moved = moving.map(f => {
      const s = this.pageSize(f.page);
      return {
        ...f,
        x: Math.min(Math.max(f.x + dx, 0), s.width - f.width),
        y: Math.min(Math.max(f.y + dy, 0), s.height - f.height),
      };
    });
    if (
      this.avoidOverlap &&
      moved.some(m => this.others(m.page, this.selection).some(o => overlaps(m, o)))
    )
      return false;
    const byId = new Map(moved.map(m => [m.id, m]));
    this.commit(
      this.fields.map(f => byId.get(f.id) ?? f),
      'nudge'
    );
    return true;
  }

  /** Fills a field; linked copies and force-apply fields of the same signer get the value too. */
  setValue(id: string, value: SignatureField['value']): number {
    const f = this.fields.find(x => x.id === id);
    if (!f) return 0;
    const ids = this.fields
      .filter(
        o =>
          o.id === id ||
          (f.groupId && o.groupId === f.groupId) ||
          (f.forceApply &&
            o.forceApply &&
            o.type === f.type &&
            o.signerId === f.signerId &&
            !o.readOnly)
      )
      .map(o => o.id);
    this.update(ids, () => ({ value }));
    return ids.length;
  }

  remove(ids: Iterable<string> = this.selection) {
    const set = new Set(ids);
    if (!set.size) return;
    this.selection = new Set();
    this.commit(this.fields.filter(f => !set.has(f.id)));
    this.editor.onRemoved(RemovedKind.Field, set.size);
  }

  duplicate() {
    const copies: SignatureField[] = [];
    for (const f of this.selected()) {
      const placed = this.free(
        {
          ...f,
          id: crypto.randomUUID(),
          groupId: undefined,
          x: f.x + 12,
          y: f.y + 12,
          value: null,
        },
        [...this.others(f.page), ...copies]
      );
      if (placed) copies.push(placed);
    }
    this.selection = new Set(copies.map(c => c.id));
    this.commit([...this.fields, ...copies]);
  }

  copy() {
    this.clipboard = this.selected().map(f => ({ ...f }));
  }

  paste(page: number, at?: { x: number; y: number }) {
    if (!this.clipboard.length) return;
    const box = boundsOf(this.clipboard);
    const dx = at ? at.x - box.x : 0;
    const dy = at ? at.y - box.y : 0;
    const copies: SignatureField[] = [];
    for (const f of this.clipboard) {
      const placed = this.free(
        {
          ...f,
          id: crypto.randomUUID(),
          page,
          x: f.x + dx,
          y: f.y + dy,
          value: null,
          groupId: undefined,
        },
        [...this.others(page), ...copies]
      );
      if (placed) copies.push(placed);
    }
    this.selection = new Set(copies.map(c => c.id));
    this.commit([...this.fields, ...copies]);
  }

  /** Places linked copies on pages; copies share a group, so filling one fills all. */
  placeOnPages(pages: number[]): number {
    const copies: SignatureField[] = [];
    const byPage = new Map<number, SignatureField[]>();
    const groupPages = new Map<string, Set<number>>();
    for (const o of this.fields) {
      const bucket = byPage.get(o.page);
      if (bucket) bucket.push(o);
      else byPage.set(o.page, [o]);
      if (!o.groupId) continue;
      const set = groupPages.get(o.groupId);
      if (set) set.add(o.page);
      else groupPages.set(o.groupId, new Set([o.page]));
    }
    const updated = this.fields.map(f => {
      if (!this.selection.has(f.id)) return f;
      const groupId = f.groupId ?? crypto.randomUUID();
      const existing = (f.groupId && groupPages.get(f.groupId)) || new Set<number>();
      for (const page of pages) {
        if (page === f.page || existing.has(page)) continue;
        const bucket = byPage.get(page) ?? [];
        const placed = this.free(
          { ...f, id: crypto.randomUUID(), page, groupId, value: null },
          bucket
        );
        if (placed) {
          copies.push(placed);
          bucket.push(placed);
          byPage.set(page, bucket);
        }
      }
      return { ...f, groupId };
    });
    this.commit([...updated, ...copies]);
    return copies.length;
  }

  align(mode: AlignMode) {
    const list = this.selected();
    if (list.length < 2) return;
    const b = boundsOf(list);
    this.update(
      list.map(f => f.id),
      f => {
        switch (mode) {
          case AlignMode.Left:
            return { x: b.x };
          case AlignMode.Center:
            return { x: b.x + b.width / 2 - f.width / 2 };
          case AlignMode.Right:
            return { x: b.x + b.width - f.width };
          case AlignMode.Top:
            return { y: b.y };
          case AlignMode.Middle:
            return { y: b.y + b.height / 2 - f.height / 2 };
          default:
            return { y: b.y + b.height - f.height };
        }
      }
    );
  }

  distribute(axis: 'x' | 'y') {
    const size = axis === 'x' ? 'width' : 'height';
    const list = [...this.selected()].sort((a, b) => a[axis] - b[axis]);
    if (list.length < 3) return;
    const first = list[0];
    const last = list[list.length - 1];
    const total = list.reduce((s, f) => s + f[size], 0);
    const gap = (last[axis] + last[size] - first[axis] - total) / (list.length - 1);
    const pos = new Map<string, number>();
    let cursor = first[axis];
    for (const f of list) {
      pos.set(f.id, cursor);
      cursor += f[size] + gap;
    }
    this.update(pos.keys(), f => ({ [axis]: pos.get(f.id)! }));
  }

  copyFormat(from: string, to: Iterable<string>) {
    const src = this.fields.find(f => f.id === from);
    if (!src) return;
    const ids = [...to].filter(i => i !== from);
    this.update(ids, () => ({
      formatting: { ...(src.formatting ?? DEFAULT_FORMATTING) },
      fontSize: src.fontSize,
      dir: src.dir,
    }));
  }

  addSigner(name: string, color: string): Signer {
    const signer = { id: crypto.randomUUID(), name, color };
    this.editor.recordFields('');
    this.doc.signers = [...this.signers, signer];
    this.onChange();
    return signer;
  }

  renameSigner(id: string, name: string) {
    this.editor.recordFields('');
    this.doc.signers = this.signers.map(s => (s.id === id ? { ...s, name } : s));
    this.onChange();
  }

  /** Removing a recipient hands their fields to the first remaining one. */
  removeSigner(id: string) {
    if (this.signers.length < 2) return;
    const left = this.signers.filter(s => s.id !== id);
    this.editor.recordFields('');
    this.doc.signers = left;
    this.doc.signatureFields = this.fields.map(f =>
      f.signerId === id ? { ...f, signerId: left[0].id } : f
    );
    if (this.activeSigner === id) this.activeSigner = left[0].id;
    this.onChange();
  }

  progress() {
    const required = this.ordered().filter(f => f.required && f.signerId === this.activeSigner);
    return required;
  }
}

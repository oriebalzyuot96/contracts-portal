/**
 * Frames and handles of the selected drawing objects, and dragging them: moving, resizing and turning them or a group's child, the Select
 * Objects box, and the rotate, flip and delete commands. Loaded when an object is first selected.
 */
import { Cancel, scheduleFrame } from '../core/utils/schedule.util';
import { edgeScroll } from './edge-scroll';
import { ObjectRef } from './editor';
import { ObjectInline } from './model';
import { ObjectBox, ObjectTools, same } from './object-tools';
import { normal, Rect, XForm } from './xform';
import { RemovedKind } from './editor.enum';
import { deg, clamp, keepResizeOnPage, turnTo, resizeTurned } from './object-drag-geometry';
import {
  el,
  track,
  bounds,
  pageSize,
  pageUnder,
  clearGhosts,
  drawGhosts,
  middle,
  childUnder,
  objectUnder,
} from './object-drag-dom';

/** Pages above which a drag applies one move per animation frame. */
const FRAME_COALESCE_PAGES = 10;

export { keepResizeOnPage, resizeTurned } from './object-drag-geometry';
export { align, anchorTo, marquee, nudge } from './object-drag-dom';

export function drawFrames(t: ObjectTools) {
  for (const f of t.frames.splice(0)) f.remove();
  const list = t.all.map(r => ({ r, b: t.box(r) }));
  if (list.some(x => !x.b)) {
    const kept = list.filter(x => x.b).map(x => x.r);
    t.primary = kept[0] ?? null;
    t.others = kept.slice(1);
    t.child = null;
  }
  list.forEach(({ r, b }) => {
    if (!b) return;
    const info = t.ed.objectInfo(r)!;
    const main = same(r, t.primary);
    const frame = frameOf(
      t,
      b,
      info.xf,
      main && !t.others.length && t.child === null,
      info.turnable
    );
    frame.dataset['testid'] = main ? 'object-frame' : 'object-frame-extra';
    const item = main && t.child !== null ? info.group?.[t.child] : undefined;
    if (item) {
      frame.classList.add('dx-frame-group');
      const inner = frameOf(t, { x: item.x, y: item.y, w: item.w, h: item.h }, item.xf, true, true);
      inner.dataset['testid'] = 'child-frame';
      inner.addEventListener('pointerdown', e => startDrag(t, e, true));
      frame.appendChild(inner);
    }
    frame.addEventListener('pointerdown', e =>
      main ? startDrag(t, e, false) : pointExtra(t, e, r)
    );
    b.pageEl.querySelector('.dx-overlay')!.appendChild(frame);
    t.frames.push(frame);
  });
}

function frameOf(
  t: ObjectTools,
  b: Rect,
  xf: XForm,
  handles: boolean,
  turnable: boolean
): HTMLElement {
  const frame = el('div', 'dx-frame');
  frame.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px${xf.rot ? `;transform:rotate(${xf.rot}deg)` : ''}`;
  if (!handles || !t.host.editable()) return frame;
  const sides = [...(b.h >= 1 ? ['n', 's'] : []), ...(b.w >= 1 ? ['e', 'w'] : [])];
  for (const corner of ['nw', 'ne', 'sw', 'se', ...sides]) {
    const h = el('div', `dx-corner dx-${corner}`);
    h.dataset['corner'] = corner;
    frame.appendChild(h);
  }
  if (turnable) {
    const r = el('div', 'dx-rot');
    r.dataset['rot'] = '1';
    r.dataset['testid'] = 'rotate-handle';
    frame.appendChild(r);
  }
  return frame;
}

/** A press on another selected object: Shift takes it out, otherwise it alone stays selected. */
function pointExtra(t: ObjectTools, e: PointerEvent, ref: ObjectRef) {
  e.preventDefault();
  e.stopPropagation();
  t.select(ref, e.shiftKey);
  if (!e.shiftKey && t.primary) startDrag(t, e, false);
}

export function startDrag(t: ObjectTools, e: PointerEvent, onChild: boolean) {
  e.preventDefault();
  e.stopPropagation();
  const ref = t.primary;
  const box = ref && t.box(ref);
  const info = ref && t.ed.objectInfo(ref);
  if (!ref || !box || !info) return;
  t.host.focus?.();
  const target = e.target as HTMLElement;
  const clicks = t.count(e);
  if (e.shiftKey && !onChild) {
    // Shift+click on the selected object takes it out of the selection.
    const under = objectUnder(e.clientX, e.clientY);
    if (under) t.select(under, true);
    return;
  }
  if (clicks === 2) {
    const k = onChild ? t.child : info.group ? childUnder(box.el, e) : null;
    const textEl = k === null ? box.el : box.el.querySelector<HTMLElement>(`[data-child="${k}"]`);
    if (textEl && t.host.enterShape(textEl, { x: e.clientX, y: e.clientY })) return;
  }
  if (!t.host.editable()) return;
  if (onChild) return dragChild(t, e, ref, box, info);
  const corner = target.dataset['corner'];
  const turning = target.dataset['rot'] === '1';
  const start = { x: e.clientX, y: e.clientY };
  const floating = info.kind === 'anchor';
  const extras = t.others
    .map(r => ({ r, b: t.box(r) }))
    .filter(
      (x): x is { r: ObjectRef; b: ObjectBox } => !!x.b && t.ed.objectInfo(x.r)?.kind === 'anchor'
    );
  const movers = [{ r: ref, b: box }, ...extras];
  const reach = bounds(t, movers);
  const startPage = box.pageEl.getBoundingClientRect();
  // Where on its page the pointer took hold, so the object keeps that point under it on any page.
  const grip = {
    x: (start.x - startPage.left) / t.host.scale() - box.x,
    y: (start.y - startPage.top) / t.host.scale() - box.y,
  };
  // Body objects of one page may move to another; header and footer objects show on every page.
  const crossable =
    !!t.host.anchorOn && movers.every(m => m.b.pageEl === box.pageEl && t.ed.inBody(m.r));
  let drop: { pageEl: HTMLElement; dx: number; dy: number } | null = null;
  const centre = middle(t, box);
  const a0 = Math.atan2(e.clientY - centre.y, e.clientX - centre.x);
  // A click (not a drag) on a selected group selects the child under it, as in Word.
  const pick =
    info.group && clicks === 1 && !corner && !turning ? childUnder(box.el, e) : undefined;
  let moved = false;
  let last = start;
  if (corner || floating || turning) t.ed.beginObjectEdit();
  // What the last move gave the model: a move that would give it the same again changes nothing.
  let applied = '';
  const fresh = (key: string) => {
    if (key === applied) return false;
    applied = key;
    return true;
  };
  let shownOn: HTMLElement | null = null;
  const follow = (ev: PointerEvent) => {
    const dx = (ev.clientX - start.x) / t.host.scale();
    const dy = (ev.clientY - start.y) / t.host.scale();
    if (!moved && Math.abs(ev.clientX - start.x) + Math.abs(ev.clientY - start.y) < 3) return;
    moved = true;
    last = { x: ev.clientX, y: ev.clientY };
    if (turning) {
      const rot = turnTo(
        info.xf.rot + deg(Math.atan2(ev.clientY - centre.y, ev.clientX - centre.x) - a0),
        ev.shiftKey
      );
      if (!fresh(String(rot))) return;
      t.ed.turnObject(ref, { ...info.xf, rot }, false);
      t.draw();
    } else if (corner) {
      // Pictures keep their proportions from a corner; shapes and groups do with Shift, as in Word.
      const keep = !(info.shape || info.group) || ev.shiftKey;
      let r = resizeTurned(
        box,
        info.xf.rot,
        corner,
        dx,
        dy,
        keep ? box.w / Math.max(box.h, 1) : null
      );
      if (floating) r = keepResizeOnPage(r, box, info.xf.rot, pageSize(t, box.pageEl));
      if (!fresh(`${r.x},${r.y},${r.w},${r.h}`)) return;
      t.ed.resizeObject(ref, r.w, r.h);
      if (floating) t.ed.moveObject(ref, r.x, r.y);
    } else if (floating) {
      const pageEl = (crossable && pageUnder(t, ev.clientX, ev.clientY)) || box.pageEl;
      const pr = pageEl.getBoundingClientRect();
      const size = pageSize(t, pageEl);
      const s = t.host.scale();
      const mx = clamp(
        (ev.clientX - pr.left) / s - grip.x - box.x,
        -reach.left,
        size.w - reach.right
      );
      const my = clamp(
        (ev.clientY - pr.top) / s - grip.y - box.y,
        -reach.top,
        size.h - reach.bottom
      );
      const key = `${mx},${my}`;
      if (key === applied && pageEl === shownOn) return;
      applied = key;
      shownOn = pageEl;
      if (pageEl === box.pageEl) {
        if (drop) clearGhosts(t);
        drop = null;
        t.ed.moveObjects(movers.map(m => ({ ref: m.r, x: m.b.x + mx, y: m.b.y + my })));
      } else {
        // Over another page: the objects wait at home while an outline shows where they will land.
        if (!drop) t.ed.moveObjects(movers.map(m => ({ ref: m.r, x: m.b.x, y: m.b.y })));
        drop = { pageEl, dx: mx, dy: my };
        drawGhosts(t, pageEl, movers, mx, my);
      }
    } else t.host.pages.style.cursor = 'grabbing';
  };
  // Moving an object scrolls the pages near the edges, so it can reach a page out of view.
  const scroll = !corner && !turning ? edgeScroll(t.host.pages, follow) : null;
  // In a long document each model change is a layout pass, so moves are applied once per frame.
  const perFrame = t.host.pages.childElementCount > FRAME_COALESCE_PAGES;
  let latest: PointerEvent | null = null;
  let stopFrame: Cancel | null = null;
  const apply = () => {
    stopFrame = null;
    const ev = latest;
    latest = null;
    if (!ev) return;
    follow(ev);
    if (moved) scroll?.at(ev);
  };
  track(
    ev => {
      if (!perFrame) {
        follow(ev);
        if (moved) scroll?.at(ev);
        return;
      }
      latest = ev;
      stopFrame ??= scheduleFrame(apply);
    },
    () => {
      stopFrame?.();
      stopFrame = null;
      apply();
      scroll?.stop();
      t.host.pages.style.cursor = '';
      if (drop) {
        clearGhosts(t);
        const d = drop;
        const centreY = box.y + d.dy + box.h / 2;
        const target = t.host.anchorOn!(d.pageEl, centreY);
        const refs = target
          ? t.ed.reanchorObjects(
              movers.map(m => ({ ref: m.r, x: m.b.x + d.dx, y: m.b.y + d.dy })),
              target
            )
          : [];
        if (refs.length) {
          t.primary = refs[0];
          t.others = refs.slice(1);
        }
      }
      if (moved && !corner && !floating && !turning) {
        const pos = t.host.hit(last.x, last.y);
        const next = pos && t.ed.moveInlineObject(ref, pos);
        if (next) t.primary = next;
      }
      if (!moved && pick !== undefined) t.child = pick;
      t.draw();
      t.host.changed();
    }
  );
}

function dragChild(
  t: ObjectTools,
  e: PointerEvent,
  ref: ObjectRef,
  box: ObjectBox,
  info: ObjectInline
) {
  const k = t.child!;
  const item = info.group?.[k];
  const target = e.target as HTMLElement;
  if (!item) return;
  if (target.classList.contains('dx-frame') && !target.dataset['corner']) {
    // A press on the child frame itself: another child under the pointer takes the selection.
    const other = childUnder(box.el, e);
    if (other !== null && other !== k) {
      t.child = other;
      t.draw();
      return;
    }
  }
  const corner = target.dataset['corner'];
  const turning = target.dataset['rot'] === '1';
  const start = { x: e.clientX, y: e.clientY };
  const g = info.xf;
  const a = (-g.rot * Math.PI) / 180;
  const frameEl = target.closest<HTMLElement>('.dx-frame')!;
  const centre = middle(t, frameEl.getBoundingClientRect());
  const a0 = Math.atan2(e.clientY - centre.y, e.clientX - centre.x);
  const g0: Rect = { x: box.x, y: box.y, w: box.w, h: box.h };
  let group: Rect = g0;
  let moved = false;
  t.ed.beginObjectEdit();
  track(
    ev => {
      const sx = (ev.clientX - start.x) / t.host.scale();
      const sy = (ev.clientY - start.y) / t.host.scale();
      if (!moved && Math.abs(sx) + Math.abs(sy) < 2) return;
      moved = true;
      // The pointer's move in the group's own (turned, flipped) frame.
      let dx = sx * Math.cos(a) - sy * Math.sin(a);
      let dy = sx * Math.sin(a) + sy * Math.cos(a);
      if (g.flipH) dx = -dx;
      if (g.flipV) dy = -dy;
      let next: Rect | null = null;
      let xf: XForm | null = null;
      if (turning)
        xf = {
          ...item.xf,
          rot: turnTo(
            item.xf.rot + deg(Math.atan2(ev.clientY - centre.y, ev.clientX - centre.x) - a0),
            ev.shiftKey
          ),
        };
      else if (corner)
        next = resizeTurned(
          item,
          item.xf.rot,
          corner,
          dx,
          dy,
          item.shape && !ev.shiftKey ? null : item.w / Math.max(item.h, 1)
        );
      else next = { x: item.x + dx, y: item.y + dy, w: item.w, h: item.h };
      // Child boxes are kept from the group's corner, which moves when the group fits its children again.
      const rel = next && { ...next, x: next.x + g0.x - group.x, y: next.y + g0.y - group.y };
      group = t.ed.editGroupChild(ref, k, { box: rel, xf }, group) ?? group;
      t.draw();
    },
    () => {
      t.draw();
      t.host.changed();
    }
  );
}

/** Turns every selected object (or the selected child) by `by` degrees, as one undo step. */
export function turnBy(t: ObjectTools, by: number) {
  const ref = t.primary;
  if (!ref) return;
  const info = t.ed.objectInfo(ref);
  const item = t.child !== null ? info?.group?.[t.child] : null;
  if (item && info) {
    const b = t.box(ref);
    t.ed.beginObjectEdit();
    if (b)
      t.ed.editGroupChild(
        ref,
        t.child!,
        { box: null, xf: { ...item.xf, rot: normal(item.xf.rot + by) } },
        b
      );
  } else {
    t.ed.beginObjectEdit();
    for (const r of t.all) {
      const i = t.ed.objectInfo(r);
      if (i?.turnable) t.ed.turnObject(r, { ...i.xf, rot: normal(i.xf.rot + by) }, false);
    }
  }
  t.draw();
  t.host.changed();
}

/** Flips every selected object (or the selected child) across its vertical or horizontal middle. */
export function flip(t: ObjectTools, horizontal: boolean) {
  const ref = t.primary;
  if (!ref) return;
  const info = t.ed.objectInfo(ref);
  const item = t.child !== null ? info?.group?.[t.child] : null;
  const flipped = (x: XForm): XForm =>
    horizontal ? { ...x, flipH: !x.flipH } : { ...x, flipV: !x.flipV };
  t.ed.beginObjectEdit();
  if (item && info) {
    const b = t.box(ref);
    if (b) t.ed.editGroupChild(ref, t.child!, { box: null, xf: flipped(item.xf) }, b);
  } else {
    for (const r of t.all) {
      const i = t.ed.objectInfo(r);
      if (i?.turnable) t.ed.turnObject(r, flipped(i.xf), false);
    }
  }
  t.draw();
  t.host.changed();
}

/** Removes the selected objects as one undo step, later ones in a paragraph first so earlier indexes hold. */
export function removeAll(t: ObjectTools) {
  const list = [...t.all].sort((a, b) => a.pid - b.pid || b.index - a.index);
  if (!list.length) return;
  t.ed.group(() => list.forEach(r => t.ed.removeObject(r)));
  t.ed.onRemoved(RemovedKind.Object, list.length);
  t.primary = null;
  t.others = [];
  t.child = null;
  t.draw();
  t.host.changed();
}

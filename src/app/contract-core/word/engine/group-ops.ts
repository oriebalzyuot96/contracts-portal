/**
 * Group shapes (wpg:wgp; [MS-ODRAWXML] 2.4 and ECMA-376 Part 1, 20.1.7.5): grouping floating
 * objects, ungrouping, and editing one child. Loaded on first use.
 *
 * A group's a:xfrm maps its child space (chOff, chExt) onto its box (off, ext); each child's own
 * a:xfrm is in that child space. Groups made here use a child space equal to the group's box in
 * EMU, so the children keep their sizes and positions on the page.
 */
import type { ObjectRef } from './editor';
import { AnchorInline, ObjectInline, Paragraph } from './model';
import { mediaOf, parseObjectRun, reparseObject } from './parser';
import { drawingObject, moved, nextDrawingId, turned } from './objects';
import { objectRun } from './serializer';
import { normal, readXform, Rect, turnPoint, XForm } from './xform';
import { A_NS, kids, parseXml, W_NS, WP_NS } from './xml';

const EMU = 9525;
const WPS_NS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
const WPG_NS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingGroup';
const PIC_NS = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
const MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const XMLNS = 'http://www.w3.org/2000/xmlns/';
const CHILDREN = new Set(['wsp', 'pic', 'grpSp', 'graphicFrame']);

export interface Placed {
  inline: ObjectInline;
  /** The object's box on its page in pixels, before turning. */
  box: Rect;
}

const e = (n: number) => String(Math.round(n * EMU));
const kid = (el: Element | null | undefined, name: string) => kids(el).find((c) => c.localName === name) ?? null;
const propsOf = (el: Element) => kid(el, 'spPr') ?? kid(el, 'grpSpPr');

/** The a:xfrm of a group child's shape properties, made when it has none. */
function xfrmOf(el: Element): Element {
  if (el.localName === 'graphicFrame') return kid(el, 'xfrm')!;
  const props = propsOf(el)!;
  let x = kids(props).find((c) => c.namespaceURI === A_NS && c.localName === 'xfrm');
  if (!x) {
    x = props.ownerDocument.createElementNS(A_NS, 'a:xfrm');
    props.insertBefore(x, props.firstChild);
  }
  return x;
}

function setPart(xfrm: Element, name: string, a: string, b: string, va: string, vb: string) {
  let el = kid(xfrm, name);
  if (!el) {
    el = xfrm.ownerDocument.createElementNS(A_NS, 'a:' + name);
    const order = ['off', 'ext', 'chOff', 'chExt'];
    const next = kids(xfrm).find((c) => order.indexOf(c.localName) > order.indexOf(name));
    xfrm.insertBefore(el, next ?? null);
  }
  el.setAttribute(a, va);
  el.setAttribute(b, vb);
}

function setXform(xfrm: Element, xf: XForm) {
  const rot = Math.round(normal(xf.rot) * 60000) % 21600000;
  if (rot) xfrm.setAttribute('rot', String(rot));
  else xfrm.removeAttribute('rot');
  for (const [k, v] of [['flipH', xf.flipH], ['flipV', xf.flipV]] as const) {
    if (v) xfrm.setAttribute(k, '1');
    else xfrm.removeAttribute(k);
  }
}

function union(list: Rect[]): Rect {
  const x = Math.min(...list.map((r) => r.x));
  const y = Math.min(...list.map((r) => r.y));
  return { x, y, w: Math.max(...list.map((r) => r.x + r.w)) - x, h: Math.max(...list.map((r) => r.y + r.h)) - y };
}

/** Moves an element into a new name, keeping its attributes and children. */
function renamed(el: Element, ns: string, qname: string): Element {
  const out = el.ownerDocument.createElementNS(ns, qname);
  for (const a of Array.from(el.attributes)) out.setAttributeNS(a.namespaceURI, a.name, a.value);
  while (el.firstChild) out.appendChild(el.firstChild);
  return out;
}

function anchorOf(run: Element): Element | null {
  return run.getElementsByTagNameNS(WP_NS, 'anchor')[0] ?? null;
}

const NS = `xmlns:w="${W_NS}" xmlns:mc="${MC_NS}" xmlns:wp="${WP_NS}" xmlns:a="${A_NS}" xmlns:wps="${WPS_NS}" xmlns:wpg="${WPG_NS}" xmlns:pic="${PIC_NS}"`;

/** A floating drawing run with the anchor settings of `like`, at a page position, holding `graphic`. */
function anchorRun(like: Element, box: Rect, uri: string, obj: Element, requires: string | null): Element {
  const id = nextDrawingId();
  const name = uri === WPG_NS ? 'Group' : uri === PIC_NS ? 'Picture' : 'Shape';
  const drawing = `<w:drawing><wp:anchor><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>${e(box.x)}</wp:posOffset></wp:positionH>` +
    `<wp:positionV relativeFrom="page"><wp:posOffset>${e(box.y)}</wp:posOffset></wp:positionV><wp:extent cx="${e(box.w)}" cy="${e(box.h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:wrapNone/><wp:docPr id="${id}" name="${name} ${id}"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="${uri}"/></a:graphic></wp:anchor></w:drawing>`;
  const xml = requires ? `<mc:AlternateContent><mc:Choice Requires="${requires}">${drawing}</mc:Choice><mc:Fallback/></mc:AlternateContent>` : drawing;
  const run = parseXml(`<w:r ${NS}>${xml}</w:r>`).documentElement;
  const anchor = anchorOf(run)!;
  // Plain attributes only: ids in other namespaces (wp14:anchorId) must stay unique.
  for (const a of Array.from(like.attributes)) if (!a.namespaceURI) anchor.setAttribute(a.name, a.value);
  // The wrapping of the source object replaces the placeholder wp:wrapNone.
  const wrap = kids(like).find((c) => c.localName.startsWith('wrap'));
  if (wrap) anchor.replaceChild(run.ownerDocument.importNode(wrap, true), kid(anchor, 'wrapNone')!);
  const copy = run.ownerDocument.importNode(obj, true) as Element;
  // Namespace declarations the run already makes are not repeated on the object.
  for (const at of Array.from(copy.attributes)) {
    if (at.namespaceURI === XMLNS && run.getAttribute(at.name) === at.value) copy.removeAttributeNode(at);
  }
  run.getElementsByTagNameNS(A_NS, 'graphicData')[0].appendChild(copy);
  return run;
}

/** One group of the objects, placed where they are; the first object's anchor settings carry over. */
export function groupRun(list: Placed[]): Element {
  // Word fits a group to its children's boxes as they are before turning.
  const bounds = union(list.map((p) => p.box));
  const first = anchorOf(list[0].inline.run)!;
  const shell = parseXml(`<wpg:wgp ${NS}><wpg:cNvGrpSpPr/><wpg:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${e(bounds.w)}" cy="${e(bounds.h)}"/>` +
    `<a:chOff x="0" y="0"/><a:chExt cx="${e(bounds.w)}" cy="${e(bounds.h)}"/></a:xfrm></wpg:grpSpPr></wpg:wgp>`).documentElement;
  const doc = shell.ownerDocument;
  for (const p of list) {
    const source = drawingObject(objectRun(p.inline));
    if (!source) continue;
    let el = doc.importNode(source, true) as Element;
    if (el.localName === 'wgp') el = renamed(el, WPG_NS, 'wpg:grpSp');
    if (el.localName === 'wsp' && !kid(el, 'cNvPr')) {
      const docPr = p.inline.run.getElementsByTagNameNS(WP_NS, 'docPr')[0];
      const nv = doc.createElementNS(WPS_NS, 'wps:cNvPr');
      nv.setAttribute('id', docPr?.getAttribute('id') ?? String(nextDrawingId()));
      nv.setAttribute('name', docPr?.getAttribute('name') ?? 'Shape');
      el.insertBefore(nv, el.firstChild);
    }
    const xfrm = xfrmOf(el);
    setPart(xfrm, 'off', 'x', 'y', e(p.box.x - bounds.x), e(p.box.y - bounds.y));
    setPart(xfrm, 'ext', 'cx', 'cy', e(p.box.w), e(p.box.h));
    shell.appendChild(el);
  }
  return anchorRun(first, bounds, WPG_NS, shell, 'wpg');
}

interface ChildSpace {
  wgp: Element;
  own: Element;
  ox: number;
  oy: number;
  /** Pixels per child-space unit. */
  sx: number;
  sy: number;
}

function childSpace(run: Element, box: Rect): ChildSpace | null {
  const wgp = drawingObject(run);
  if (wgp?.localName !== 'wgp') return null;
  const own = xfrmOf(wgp);
  const part = (n: string) => kid(own, n);
  const ch = part('chExt') ?? part('ext');
  const off = part('chOff') ?? part('off');
  return {
    wgp, own,
    ox: +(off?.getAttribute('x') ?? 0), oy: +(off?.getAttribute('y') ?? 0),
    sx: box.w / (+(ch?.getAttribute('cx') ?? 0) || 1), sy: box.h / (+(ch?.getAttribute('cy') ?? 0) || 1),
  };
}

const childList = (wgp: Element) => kids(wgp).filter((c) => CHILDREN.has(c.localName));

function childBox(c: Element, s: ChildSpace): Rect {
  const x = xfrmOf(c);
  const off = kid(x, 'off');
  const ext = kid(x, 'ext');
  return {
    x: (+(off?.getAttribute('x') ?? 0) - s.ox) * s.sx, y: (+(off?.getAttribute('y') ?? 0) - s.oy) * s.sy,
    w: +(ext?.getAttribute('cx') ?? 0) * s.sx, h: +(ext?.getAttribute('cy') ?? 0) * s.sy,
  };
}

/** Separate floating objects for the children of a group, where they show on the page. */
export function ungroupRuns(inline: AnchorInline, box: Rect): Element[] {
  const run = objectRun(inline);
  const space = childSpace(run, box);
  const like = anchorOf(run);
  if (!space || !like) return [];
  const g = inline.xf;
  const gx = box.x + box.w / 2;
  const gy = box.y + box.h / 2;
  const mirrored = g.flipH !== g.flipV;
  return childList(space.wgp).map((c) => {
    const b = childBox(c, space);
    let cx = box.x + b.x + b.w / 2;
    let cy = box.y + b.y + b.h / 2;
    if (g.flipH) cx = 2 * gx - cx;
    if (g.flipV) cy = 2 * gy - cy;
    const mid = turnPoint(cx, cy, gx, gy, g.rot);
    const own = readXform(xfrmOf(c));
    const xf: XForm = { rot: normal((mirrored ? -own.rot : own.rot) + g.rot), flipH: own.flipH !== g.flipH, flipV: own.flipV !== g.flipV };
    const place: Rect = { x: mid.x - b.w / 2, y: mid.y - b.h / 2, w: b.w, h: b.h };
    let el = c.cloneNode(true) as Element;
    let uri = el.namespaceURI ?? '';
    let requires: string | null = null;
    if (el.localName === 'grpSp') {
      el = renamed(el, WPG_NS, 'wpg:wgp');
      uri = WPG_NS;
      requires = 'wpg';
    } else if (el.localName === 'wsp') {
      kid(el, 'cNvPr')?.remove();
      uri = WPS_NS;
      requires = 'wps';
    } else if (el.localName === 'graphicFrame') {
      // A chart or diagram frame: its a:graphic holds the object.
      const inner = el.getElementsByTagNameNS(A_NS, 'graphicData')[0];
      el = inner?.firstElementChild ?? el;
      uri = inner?.getAttribute('uri') ?? uri;
    }
    if (el.localName !== 'graphicFrame' && el.localName !== 'chart' && el.localName !== 'relIds') {
      const x = xfrmOf(el);
      setPart(x, 'off', 'x', 'y', '0', '0');
      setPart(x, 'ext', 'cx', 'cy', e(b.w), e(b.h));
    }
    return turned(anchorRun(like, place, uri, el, requires), xf, b.w, b.h);
  });
}

export interface ChildChange {
  /** New box of the child in pixels from the group's corner, before turning; null keeps it. */
  box: Rect | null;
  xf: XForm | null;
}

/**
 * Changes one child of a group. An unturned group then fits its children again, as Word keeps a
 * group's box around its children; the returned box is the group's new place on the page.
 */
export function childEdited(inline: ObjectInline, index: number, change: ChildChange, box: Rect): { run: Element; box: Rect } {
  const run = objectRun(inline);
  const space = childSpace(run, box);
  const c = space && childList(space.wgp)[index];
  if (!space || !c) return { run, box };
  const x = xfrmOf(c);
  if (change.box) {
    setPart(x, 'off', 'x', 'y', String(Math.round(space.ox + change.box.x / space.sx)), String(Math.round(space.oy + change.box.y / space.sy)));
    setPart(x, 'ext', 'cx', 'cy', String(Math.round(change.box.w / space.sx)), String(Math.round(change.box.h / space.sy)));
  }
  if (change.xf) setXform(x, change.xf);
  if (inline.xf.rot) return { run, box };
  const all = union(childList(space.wgp).map((k) => childBox(k, space)));
  const next: Rect = { x: box.x + all.x, y: box.y + all.y, w: all.w, h: all.h };
  setPart(space.own, 'chOff', 'x', 'y', String(Math.round(space.ox + all.x / space.sx)), String(Math.round(space.oy + all.y / space.sy)));
  setPart(space.own, 'chExt', 'cx', 'cy', String(Math.round(all.w / space.sx)), String(Math.round(all.h / space.sy)));
  setPart(space.own, 'ext', 'cx', 'cy', e(all.w), e(all.h));
  const extent = run.getElementsByTagNameNS(WP_NS, 'extent')[0];
  extent?.setAttribute('cx', e(all.w));
  extent?.setAttribute('cy', e(all.h));
  return { run, box: next };
}

/** The editor internals the group commands work through. */
export interface ObjectAccess {
  find(ref: ObjectRef): { para: Paragraph; inline: ObjectInline } | null;
  record(): void;
  /** A paragraph changed; `normalize` merges its runs after a removal. */
  changed(p: Paragraph, normalize?: boolean): void;
  done(): void;
  /** The story part a paragraph belongs to: a header or footer part, or the body. */
  part(p: Paragraph): object;
  canGroup(ref: ObjectRef): boolean;
}

/**
 * Groups floating objects of one part (wpg:wgp), at their page boxes. The group takes the first
 * object's place and anchor settings. Returns the group, or null when they can't group.
 */
export function groupObjects(ed: ObjectAccess, list: { ref: ObjectRef; box: Rect }[]): ObjectRef | null {
  const found = list.filter((x) => ed.canGroup(x.ref)).map((x) => ({ ...x, o: ed.find(x.ref)! }));
  if (found.length < 2 || new Set(found.map((x) => ed.part(x.o.para))).size > 1) return null;
  ed.record();
  const run = groupRun(found.map((x) => ({ inline: x.o.inline, box: x.box })));
  const host = found[0];
  let index = host.ref.index;
  host.o.para.inlines[index] = parseObjectRun(run, mediaOf(found.map((x) => x.o.inline)), host.o.inline.rPr, host.o.inline.wrap);
  for (const x of found.slice(1).sort((a, b) => b.ref.index - a.ref.index)) {
    x.o.para.inlines.splice(x.ref.index, 1);
    if (x.o.para === host.o.para && x.ref.index < index) index--;
    ed.changed(x.o.para, true);
  }
  ed.changed(host.o.para);
  ed.done();
  return { pid: host.o.para.id, index };
}

/** Splits a group into floating objects where its children show; returns them. */
export function ungroupObject(ed: ObjectAccess, ref: ObjectRef, box: Rect): ObjectRef[] {
  const o = ed.find(ref);
  if (!o || o.inline.kind !== 'anchor' || !o.inline.group) return [];
  ed.record();
  const media = mediaOf([o.inline]);
  const parsed = ungroupRuns(o.inline, box).map((r) => parseObjectRun(r, media, o.inline.rPr, o.inline.wrap));
  o.para.inlines.splice(ref.index, 1, ...parsed);
  ed.changed(o.para);
  ed.done();
  return parsed.map((_, k) => ({ pid: o.para.id, index: ref.index + k }));
}

/** Changes one child of a group in place; returns the group's new page box. */
export function editGroupChild(ed: ObjectAccess, ref: ObjectRef, child: number, change: ChildChange, box: Rect): Rect | null {
  const o = ed.find(ref);
  if (!o?.inline.group) return null;
  const out = childEdited(o.inline, child, change, box);
  const moves = o.inline.kind === 'anchor' && (Math.abs(out.box.x - box.x) > 0.01 || Math.abs(out.box.y - box.y) > 0.01);
  o.para.inlines[ref.index] = reparseObject(moves ? moved(out.run, out.box.x, out.box.y) : out.run, o.inline);
  ed.changed(o.para);
  ed.done();
  return out.box;
}

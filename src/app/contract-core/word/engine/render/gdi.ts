/**
 * A small GDI device context that draws on a canvas. EMF and WMF records are both played through it
 * ([MS-EMF] 3.1 and [MS-WMF] 3.1 describe the shared drawing model).
 */
import { Bitmap, bitmapCanvas } from './dib';
import {
  Matrix,
  Pt,
  Brush,
  GdiObject,
  Clip,
  Dc,
  TextOptions,
  IDENTITY,
  PS_NULL,
  BS_NULL,
  BS_HATCHED,
  TA_UPDATECP,
  TA_RTLREADING,
  OPAQUE,
  RTL,
  multiply,
  newDc,
  hatchPattern,
} from './gdi-objects';

export type { Brush, Dc, Font, GdiObject, Matrix, Pen, Pt, TextOptions } from './gdi-objects';
export { colorRef, IDENTITY, multiply, stockObject } from './gdi-objects';

export class GdiPlayer {
  dc: Dc = newDc();
  private stack: Dc[] = [];
  readonly objects = new Map<number, GdiObject>();
  /** The open path bracket (BeginPath..EndPath), in logical units. */
  path: Path2D | null = null;
  private pathMatrix: Matrix = IDENTITY;
  private applied: Clip[] = [];

  /**
   * @param output maps device units onto the canvas.
   * @param page maps page units (after the world transform) to device units for the current DC.
   */
  constructor(
    readonly ctx: OffscreenCanvasRenderingContext2D,
    private readonly output: Matrix,
    private readonly page: (dc: Dc) => Matrix,
  ) {
    ctx.save();
  }

  /** Logical to canvas pixels. */
  matrix(): Matrix {
    return multiply(this.output, multiply(this.page(this.dc), this.dc.world));
  }

  /** Logical to device units. */
  deviceMatrix(): Matrix {
    return multiply(this.page(this.dc), this.dc.world);
  }

  save() {
    this.stack.push({ ...this.dc });
  }

  restore(n: number) {
    const depth = n < 0 ? this.stack.length + n : n - 1;
    if (depth < 0 || depth >= this.stack.length) return;
    this.dc = this.stack[depth];
    this.stack.length = depth;
  }

  select(obj: GdiObject | null | undefined) {
    if (!obj) return;
    if (obj.kind === 'pen') this.dc.pen = obj.pen;
    else if (obj.kind === 'brush') this.dc.brush = obj.brush;
    else if (obj.kind === 'font') this.dc.font = obj.font;
  }

  // Clipping ---------------------------------------------------------------------------------------

  private rectPath(l: number, t: number, r: number, b: number): Path2D {
    const p = new Path2D();
    p.rect(Math.min(l, r), Math.min(t, b), Math.abs(r - l), Math.abs(b - t));
    return p;
  }

  intersectClip(l: number, t: number, r: number, b: number) {
    this.dc.clip = [...this.dc.clip, { path: this.rectPath(l, t, r, b), matrix: this.deviceMatrix(), rule: 'nonzero' }];
  }

  excludeClip(l: number, t: number, r: number, b: number) {
    const p = this.rectPath(-1e7, -1e7, 1e7, 1e7);
    p.addPath(this.rectPath(l, t, r, b));
    this.dc.clip = [...this.dc.clip, { path: p, matrix: this.deviceMatrix(), rule: 'evenodd' }];
  }

  /** Region in device units; mode is RGN_AND 1, OR 2, XOR 3, DIFF 4, COPY 5. */
  regionClip(rects: number[][], mode: number) {
    const p = new Path2D();
    for (const [l, t, r, b] of rects) p.rect(l, t, r - l, b - t);
    if (mode === 5) this.dc.clip = rects.length ? [{ path: p, matrix: IDENTITY, rule: 'nonzero' }] : [];
    else if (mode === 1) this.dc.clip = [...this.dc.clip, { path: p, matrix: IDENTITY, rule: 'nonzero' }];
    else if (mode === 4) {
      const all = this.rectPath(-1e7, -1e7, 1e7, 1e7);
      all.addPath(p);
      this.dc.clip = [...this.dc.clip, { path: all, matrix: IDENTITY, rule: 'evenodd' }];
    } else this.dc.clip = [];
  }

  clipToPath(mode: number) {
    if (!this.path) return;
    const clip: Clip = { path: this.path, matrix: multiply(this.page(this.dc), this.dc.world), rule: this.dc.fillRule };
    this.dc.clip = mode === 5 ? [clip] : mode === 1 ? [...this.dc.clip, clip] : this.dc.clip;
    this.path = null;
  }

  private syncClip() {
    if (this.applied === this.dc.clip) return;
    this.ctx.restore();
    this.ctx.save();
    for (const c of this.dc.clip) {
      this.ctx.setTransform(...multiply(this.output, c.matrix));
      this.ctx.clip(c.path, c.rule);
    }
    this.applied = this.dc.clip;
  }

  // Painting ---------------------------------------------------------------------------------------

  private begin(m = this.matrix()) {
    this.syncClip();
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.setTransform(...m);
  }

  private stroke(p: Path2D, m: Matrix) {
    const pen = this.dc.pen;
    if (pen.style === PS_NULL || (pen.style & 15) === PS_NULL) return;
    const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
    const out = Math.sqrt(Math.abs(this.output[0] * this.output[3])) || 1;
    const geometric = (pen.style & 0x10000) !== 0 || pen.width > 1;
    const canvasWidth = Math.max(geometric ? pen.width * scale : out, 1);
    const w = canvasWidth / scale;
    const c = this.ctx;
    c.strokeStyle = pen.color;
    c.lineWidth = w;
    const cap = pen.style & 0xf00;
    c.lineCap = cap === 0x100 ? 'square' : cap === 0x200 ? 'butt' : 'round';
    const join = pen.style & 0xf000;
    c.lineJoin = join === 0x1000 ? 'bevel' : join === 0x2000 ? 'miter' : 'round';
    const dash = [[], [6, 2], [1, 1], [6, 2, 1, 2], [6, 2, 1, 2, 1, 2]][pen.style & 15] ?? [];
    c.setLineDash(dash.map((d) => d * Math.max(w, 1 / scale)));
    if (dash.length) c.lineCap = 'butt';
    c.stroke(p);
  }

  private fill(p: Path2D) {
    const b = this.dc.brush;
    if (b.style === BS_NULL) return;
    const c = this.ctx;
    if (b.style === BS_HATCHED) {
      c.fillStyle = c.createPattern(hatchPattern(b.color, b.hatch, this.dc.bkMode === OPAQUE ? this.dc.bkColor : null), 'repeat') ?? b.color;
    } else if (b.pattern) c.fillStyle = c.createPattern(b.pattern, 'repeat') ?? b.color;
    else c.fillStyle = b.color;
    c.fill(p, this.dc.fillRule);
  }

  /** Builds a figure; inside a path bracket it is added to the path instead of being painted. */
  shape(build: (p: Path2D) => void, fill: boolean, stroke = true) {
    if (this.path) {
      build(this.path);
      return;
    }
    const p = new Path2D();
    build(p);
    const m = this.matrix();
    this.begin(m);
    if (fill) this.fill(p);
    if (stroke) this.stroke(p, m);
  }

  beginPath() {
    this.path = new Path2D();
    this.path.moveTo(this.dc.pos.x, this.dc.pos.y);
    this.pathMatrix = this.matrix();
  }

  endPath() {
    // The path stays open for FillPath/StrokePath/SelectClipPath.
  }

  paintPath(fill: boolean, stroke: boolean) {
    const p = this.path;
    if (!p) return;
    this.path = null;
    this.begin(this.pathMatrix);
    if (fill) this.fill(p);
    if (stroke) this.stroke(p, this.pathMatrix);
  }

  closeFigure() {
    this.path?.closePath();
  }

  moveTo(x: number, y: number) {
    this.dc.pos = { x, y };
    this.path?.moveTo(x, y);
  }

  lineTo(x: number, y: number) {
    const from = this.dc.pos;
    if (this.path) this.path.lineTo(x, y);
    else this.shape((p) => {
      p.moveTo(from.x, from.y);
      p.lineTo(x, y);
    }, false);
    this.dc.pos = { x, y };
  }

  poly(points: Pt[], close: boolean, fill: boolean) {
    if (!points.length) return;
    this.shape((p) => {
      p.moveTo(points[0].x, points[0].y);
      for (const q of points.slice(1)) p.lineTo(q.x, q.y);
      if (close) p.closePath();
    }, fill);
  }

  polyPoly(groups: Pt[][], close: boolean) {
    this.shape((p) => {
      for (const g of groups) {
        if (!g.length) continue;
        p.moveTo(g[0].x, g[0].y);
        for (const q of g.slice(1)) p.lineTo(q.x, q.y);
        if (close) p.closePath();
      }
    }, close);
  }

  /** Polyline or Bezier continuing from the current position (…To records). */
  polyTo(points: Pt[], bezier: boolean) {
    if (!points.length) return;
    const from = this.dc.pos;
    const add = (p: Path2D) => {
      if (bezier) {
        for (let i = 0; i + 2 < points.length; i += 3) p.bezierCurveTo(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y, points[i + 2].x, points[i + 2].y);
      } else for (const q of points) p.lineTo(q.x, q.y);
    };
    if (this.path) add(this.path);
    else this.shape((p) => {
      p.moveTo(from.x, from.y);
      add(p);
    }, false);
    this.dc.pos = points[points.length - 1];
  }

  bezier(points: Pt[]) {
    if (points.length < 4) return;
    this.shape((p) => {
      p.moveTo(points[0].x, points[0].y);
      for (let i = 1; i + 2 < points.length; i += 3) p.bezierCurveTo(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y, points[i + 2].x, points[i + 2].y);
    }, false);
  }

  /** PolyDraw: point types PT_MOVETO 6, PT_LINETO 2, PT_BEZIERTO 4, with PT_CLOSEFIGURE 1. */
  polyDraw(points: Pt[], types: number[]) {
    this.shape((p) => {
      p.moveTo(this.dc.pos.x, this.dc.pos.y);
      for (let i = 0; i < points.length; i++) {
        const t = types[i] & ~1;
        const q = points[i];
        if (t === 6) p.moveTo(q.x, q.y);
        else if (t === 4 && i + 2 < points.length) {
          p.bezierCurveTo(q.x, q.y, points[i + 1].x, points[i + 1].y, points[i + 2].x, points[i + 2].y);
          i += 2;
        } else p.lineTo(q.x, q.y);
        if (types[i] & 1) p.closePath();
      }
    }, false);
    if (points.length) this.dc.pos = points[points.length - 1];
  }

  rectangle(l: number, t: number, r: number, b: number, rx = 0, ry = 0) {
    this.shape((p) => {
      const x = Math.min(l, r);
      const y = Math.min(t, b);
      const w = Math.abs(r - l);
      const h = Math.abs(b - t);
      if (rx && ry) p.roundRect(x, y, w, h, [Math.min(Math.abs(rx) / 2, w / 2)]);
      else p.rect(x, y, w, h);
    }, true);
  }

  ellipse(l: number, t: number, r: number, b: number) {
    this.shape((p) => {
      p.ellipse((l + r) / 2, (t + b) / 2, Math.abs(r - l) / 2, Math.abs(b - t) / 2, 0, 0, Math.PI * 2);
    }, true);
  }

  /** Arc, Chord, Pie and ArcTo: an elliptic arc from the start radial to the end radial. */
  arc(l: number, t: number, r: number, b: number, sx: number, sy: number, ex: number, ey: number, kind: 'arc' | 'chord' | 'pie' | 'arcTo') {
    const cx = (l + r) / 2;
    const cy = (t + b) / 2;
    const rx = Math.abs(r - l) / 2;
    const ry = Math.abs(b - t) / 2;
    if (!rx || !ry) return;
    const a0 = Math.atan2((sy - cy) * rx, (sx - cx) * ry);
    let a1 = Math.atan2((ey - cy) * rx, (ex - cx) * ry);
    const m = this.matrix();
    const flipped = m[0] * m[3] - m[1] * m[2] < 0;
    const anticlockwise = this.dc.arcCcw !== flipped;
    if (a1 === a0) a1 += anticlockwise ? -Math.PI * 2 : Math.PI * 2;
    const build = (p: Path2D) => {
      if (kind === 'pie') p.moveTo(cx, cy);
      else if (kind === 'arcTo' && !this.path) p.moveTo(this.dc.pos.x, this.dc.pos.y);
      if (kind === 'arcTo' || kind === 'pie') p.lineTo(cx + rx * Math.cos(a0), cy + ry * Math.sin(a0));
      else p.moveTo(cx + rx * Math.cos(a0), cy + ry * Math.sin(a0));
      p.ellipse(cx, cy, rx, ry, 0, a0, a1, anticlockwise);
      if (kind === 'pie' || kind === 'chord') p.closePath();
    };
    this.shape(build, kind === 'pie' || kind === 'chord');
    if (kind === 'arcTo') this.dc.pos = { x: cx + rx * Math.cos(a1), y: cy + ry * Math.sin(a1) };
  }

  fillRects(rects: number[][], brush: Brush | null, device: boolean) {
    const p = new Path2D();
    for (const [l, t, r, b] of rects) p.rect(l, t, r - l, b - t);
    const keep = this.dc.brush;
    if (brush) this.dc.brush = brush;
    this.begin(device ? this.output : this.matrix());
    this.fill(p);
    this.dc.brush = keep;
  }

  /** Fills a logical rectangle for blits without a source bitmap (PATCOPY, BLACKNESS, WHITENESS…). */
  patBlt(x: number, y: number, w: number, h: number, rop: number) {
    const colour = rop === 0x42 ? 'rgb(0,0,0)' : rop === 0xff0062 ? 'rgb(255,255,255)' : null;
    if (!colour && rop !== 0xf00021 && rop !== 0x5a0049) return;
    const p = new Path2D();
    p.rect(x, y, w, h);
    this.begin();
    if (rop === 0x5a0049) this.ctx.globalCompositeOperation = 'difference';
    if (colour) {
      this.ctx.fillStyle = colour;
      this.ctx.fill(p);
    } else this.fill(p);
  }

  // Bitmaps and text -------------------------------------------------------------------------------

  /** Draws part of a bitmap into a logical rectangle. Source y counts from the top of the image. */
  bitmap(bmp: Bitmap, dx: number, dy: number, dw: number, dh: number, sx: number, sy: number, sw: number, sh: number, rop: number) {
    if (!sw || !sh || !dw || !dh) return;
    const canvas = bitmapCanvas(bmp);
    const m = multiply(this.matrix(), [dw / sw, 0, 0, dh / sh, dx, dy]);
    this.begin(m);
    const ops: Record<number, GlobalCompositeOperation> = { 0x8800c6: 'multiply', 0xee0086: 'lighten', 0x660046: 'difference', 0xbb0226: 'multiply' };
    this.ctx.globalCompositeOperation = ops[rop] ?? 'source-over';
    this.ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
  }

  text(x: number, y: number, str: string, o: TextOptions = {}) {
    if (!str) return;
    const dc = this.dc;
    const c = this.ctx;
    const update = (dc.textAlign & TA_UPDATECP) !== 0;
    if (update) ({ x, y } = dc.pos);
    const m = this.matrix();
    if (o.rect && (o.opaque || o.clipped)) {
      const [l, t, r, b] = o.rect;
      const p = this.rectPath(l, t, r, b);
      if (o.opaque) {
        this.begin(m);
        c.fillStyle = dc.bkColor;
        c.fill(p);
      }
    }
    const f = dc.font;
    const sy = Math.hypot(m[2], m[3]) || 1;
    const sx = Math.hypot(m[0], m[1]) || 1;
    const em = (f.height < 0 ? -f.height : f.height > 0 ? f.height * 0.82 : 12) * sy;
    if (em < 0.5) return;
    this.begin(IDENTITY);
    c.save();
    if (o.rect && o.clipped) {
      c.setTransform(...m);
      c.clip(this.rectPath(...o.rect));
      c.setTransform(...IDENTITY);
    }
    const px = m[0] * x + m[2] * y + m[4];
    const py = m[1] * x + m[3] * y + m[5];
    c.translate(px, py);
    if (f.escapement) c.rotate((-f.escapement / 10) * (Math.PI / 180));
    const family = f.face ? `"${f.face.replace(/"/g, '')}", ` : '';
    c.font = `${f.italic ? 'italic ' : ''}${Math.min(Math.max(f.weight || 400, 100), 900)} ${em}px ${family}Arial, sans-serif`;
    const rtl = o.rtl || (dc.textAlign & TA_RTLREADING) !== 0 || RTL.test(str);
    c.direction = rtl ? 'rtl' : 'ltr';
    const v = dc.textAlign & 24;
    c.textBaseline = v === 8 ? 'bottom' : v === 24 ? 'alphabetic' : 'top';
    const h = dc.textAlign & 6;
    const width = o.dx && o.dx.length >= str.length ? o.dx.slice(0, str.length).reduce((a, b) => a + b, 0) * sx : c.measureText(str).width;
    const left = h === 6 ? -width / 2 : h === 2 ? -width : 0;
    if (dc.bkMode === OPAQUE && !o.opaque) {
      c.fillStyle = dc.bkColor;
      const top = v === 0 ? 0 : v === 8 ? -em : -em * 0.8;
      c.fillRect(left, top, width, em);
    }
    c.fillStyle = dc.textColor;
    c.textAlign = 'left';
    if (o.dx && !rtl && o.dx.length >= str.length) {
      let at = left;
      for (let i = 0; i < str.length; i++) {
        c.fillText(str[i], at, 0);
        at += o.dx[i] * sx;
      }
    } else if (o.dx && o.dx.length >= str.length) c.fillText(str, left, 0, width > 0 ? width * 1.05 : undefined);
    else c.fillText(str, left, 0);
    if (f.underline || f.strike) {
      const base = v === 0 ? em * 0.8 : v === 8 ? -em * 0.2 : 0;
      c.fillRect(left, base + (f.underline ? em * 0.1 : -em * 0.3), width, Math.max(em / 16, 1));
    }
    c.restore();
    if (update) dc.pos = { x: x + width / sx, y };
  }
}

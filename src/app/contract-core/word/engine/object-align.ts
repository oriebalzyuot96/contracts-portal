import { Rect } from './xform';

/** Word's Align and Distribute commands for drawing objects. */
export enum AlignMode {
  Left = 'left',
  Center = 'center',
  Right = 'right',
  Top = 'top',
  Middle = 'middle',
  Bottom = 'bottom',
  DistributeH = 'distributeH',
  DistributeV = 'distributeV',
}

const HORIZONTAL = new Set([AlignMode.Left, AlignMode.Center, AlignMode.Right, AlignMode.DistributeH]);

/**
 * New top-left corners for `boxes` after the command. A single object aligns to `page`; several
 * align to the box that holds them all. Distribute needs three objects and spaces the gaps
 * between them equally, keeping the outer two where they are.
 */
export function alignedPositions(boxes: Rect[], mode: AlignMode, page: Rect): { x: number; y: number }[] {
  const keep = boxes.map(b => ({ x: b.x, y: b.y }));
  if (!boxes.length) return keep;
  const frame =
    boxes.length === 1
      ? page
      : {
          x: Math.min(...boxes.map(b => b.x)),
          y: Math.min(...boxes.map(b => b.y)),
          w: Math.max(...boxes.map(b => b.x + b.w)) - Math.min(...boxes.map(b => b.x)),
          h: Math.max(...boxes.map(b => b.y + b.h)) - Math.min(...boxes.map(b => b.y)),
        };
  if (mode === AlignMode.DistributeH || mode === AlignMode.DistributeV) {
    if (boxes.length < 3) return keep;
    const h = mode === AlignMode.DistributeH;
    const order = boxes.map((_, i) => i).sort((a, b) => (h ? boxes[a].x - boxes[b].x : boxes[a].y - boxes[b].y));
    const size = (i: number) => (h ? boxes[i].w : boxes[i].h);
    const total = (h ? frame.w : frame.h) - order.reduce((n, i) => n + size(i), 0);
    const gap = total / (order.length - 1);
    let at = h ? frame.x : frame.y;
    for (const i of order) {
      if (h) keep[i].x = at;
      else keep[i].y = at;
      at += size(i) + gap;
    }
    return keep;
  }
  boxes.forEach((b, i) => {
    switch (mode) {
      case AlignMode.Left:
        keep[i].x = frame.x;
        break;
      case AlignMode.Center:
        keep[i].x = frame.x + (frame.w - b.w) / 2;
        break;
      case AlignMode.Right:
        keep[i].x = frame.x + frame.w - b.w;
        break;
      case AlignMode.Top:
        keep[i].y = frame.y;
        break;
      case AlignMode.Middle:
        keep[i].y = frame.y + (frame.h - b.h) / 2;
        break;
      case AlignMode.Bottom:
        keep[i].y = frame.y + frame.h - b.h;
        break;
    }
  });
  return keep;
}

export const isHorizontalMode = (mode: AlignMode) => HORIZONTAL.has(mode);

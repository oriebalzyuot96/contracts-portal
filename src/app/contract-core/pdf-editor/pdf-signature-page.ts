import type { PdfRect } from './models/geometry-pdf-rect.model';
import type { PageSize } from './models/page-ops-page-size.model';
import type { SignatureLayout } from './types/page-ops-signature-layout.types';
import type { SignatureBlock } from './models/signature-page-signature-block.model';
import type { SignaturePagePlan } from './models/signature-page-plan.model';
import type { SignaturePageText } from './models/signature-page-text.model';

const MARGIN = 48;
const TITLE_HEIGHT = 40;
/** The sizes the placing screens give these fields, so the drawn lines match the fields exactly. */
const SIGN = { width: 120, height: 60 };
const DATE = { width: 100, height: 12 };

/**
 * Where each party's name, signature and date go on a signatures page of `size` for `parties`
 * parties. "blank" has the title only, for placing fields freely. Blocks that would run off the
 * page are left out, so the page never overflows.
 */
export function planSignaturePage(layout: SignatureLayout, size: PageSize, parties: number, rtl = false): SignaturePagePlan {
  const inner = size.width - MARGIN * 2;
  const title = { x: MARGIN, y: MARGIN, width: inner, height: TITLE_HEIGHT };
  const top = MARGIN + TITLE_HEIGHT + 24;
  const bottom = size.height - MARGIN;
  const blocks: SignatureBlock[] = [];
  const fits = (box: PdfRect) => box.y + box.height <= bottom;
  const flip = (r: PdfRect): PdfRect => (rtl ? { ...r, x: size.width - r.x - r.width } : r);
  const block = (b: SignatureBlock): SignatureBlock =>
    rtl ? { box: flip(b.box), name: flip(b.name), signature: flip(b.signature), date: flip(b.date) } : b;

  if (layout === 'cards') {
    const gap = 20;
    const width = (inner - gap) / 2;
    const height = 170;
    for (let i = 0; i < parties; i++) {
      const box = { x: MARGIN + (i % 2) * (width + gap), y: top + Math.floor(i / 2) * (height + gap), width, height };
      if (!fits(box)) break;
      blocks.push(
        block({
          box,
          name: { x: box.x + 12, y: box.y + 12, width: width - 24, height: 18 },
          signature: { x: box.x + 12, y: box.y + 36, ...SIGN },
          date: { x: box.x + 12, y: box.y + 124, ...DATE },
        })
      );
    }
  } else if (layout === 'table') {
    const header = 28;
    const row = 76;
    const nameW = inner * 0.4;
    const signW = inner * 0.35;
    for (let i = 0; i < parties; i++) {
      const box = { x: MARGIN, y: top + header + i * row, width: inner, height: row };
      if (!fits(box)) break;
      blocks.push(
        block({
          box,
          name: { x: MARGIN + 8, y: box.y + 29, width: nameW - 16, height: 18 },
          signature: { x: MARGIN + nameW + 8, y: box.y + 8, ...SIGN },
          date: { x: MARGIN + nameW + signW + 8, y: box.y + 32, ...DATE },
        })
      );
    }
  } else if (layout === 'lines') {
    const height = 130;
    for (let i = 0; i < parties; i++) {
      const box = { x: MARGIN, y: top + i * height, width: inner, height: height - 14 };
      if (!fits(box)) break;
      blocks.push(
        block({
          box,
          name: { x: MARGIN, y: box.y, width: inner, height: 18 },
          signature: { x: MARGIN + 90, y: box.y + 24, ...SIGN },
          date: { x: MARGIN + 90, y: box.y + 96, ...DATE },
        })
      );
    }
  }
  return { title, blocks };
}

/**
 * Draws a signatures page as a PNG at `scale` × its size, through a canvas so Arabic letters join
 * and run right to left as the browser writes them. The page is paper: black ink on white.
 */
export async function drawSignaturePage(
  layout: SignatureLayout,
  size: PageSize,
  names: readonly string[],
  text: SignaturePageText,
  scale = 2
): Promise<{ png: Uint8Array; plan: SignaturePagePlan }> {
  const rtl = text.dir === 'rtl';
  const plan = planSignaturePage(layout, size, names.length, rtl);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(size.width * scale);
  canvas.height = Math.round(size.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.direction = text.dir;
  ctx.textBaseline = 'middle';
  const family = getComputedStyle(document.body).fontFamily || 'Arial, sans-serif';
  const ink = '#1a1a1a';
  const muted = '#6b6b6b';
  const rule = '#9a9a9a';
  const write = (value: string, r: PdfRect, px: number, weight = 400, color = ink, align: 'start' | 'end' = 'start') => {
    ctx.font = `${weight} ${px}px ${family}`;
    ctx.fillStyle = color;
    ctx.textAlign = align === 'start' ? (rtl ? 'right' : 'left') : rtl ? 'left' : 'right';
    const x = (align === 'start') !== rtl ? r.x : r.x + r.width;
    ctx.fillText(value, x, r.y + r.height / 2, r.width);
  };
  const line = (x1: number, y1: number, x2: number, y2: number, color = rule) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  const labelBefore = (label: string, field: PdfRect) => {
    const r = rtl ? { x: field.x + field.width + 8, y: field.y, width: 80, height: field.height } : { x: field.x - 88, y: field.y, width: 80, height: field.height };
    write(label, r, 10, 400, muted, 'end');
  };

  write(text.title, plan.title, 20, 700);
  line(plan.title.x, plan.title.y + plan.title.height + 6, plan.title.x + plan.title.width, plan.title.y + plan.title.height + 6, ink);

  if (layout === 'table' && plan.blocks.length) {
    const first = plan.blocks[0];
    const head = { x: first.box.x, y: first.box.y - 28, width: first.box.width, height: 28 };
    ctx.fillStyle = '#f2f2f2';
    ctx.fillRect(head.x, head.y, head.width, head.height);
    write(text.name, { ...first.name, y: head.y + 5 }, 11, 600);
    write(text.signature, { ...first.signature, y: head.y, height: 28 }, 11, 600);
    write(text.date, { ...first.date, y: head.y + 5 }, 11, 600);
    ctx.strokeStyle = rule;
    ctx.strokeRect(head.x, head.y, head.width, head.height + first.box.height * plan.blocks.length);
  }

  plan.blocks.forEach((b, i) => {
    const name = names[i] ?? '';
    if (layout === 'cards') {
      ctx.strokeStyle = rule;
      ctx.lineWidth = 0.8;
      ctx.strokeRect(b.box.x, b.box.y, b.box.width, b.box.height);
      write(name, b.name, 12, 700);
      write(text.signature, { ...b.signature, y: b.signature.y + b.signature.height, height: 14 }, 9, 400, muted);
      line(b.signature.x, b.signature.y + b.signature.height, b.signature.x + b.signature.width, b.signature.y + b.signature.height);
      write(text.date, { ...b.date, y: b.date.y + b.date.height, height: 12 }, 9, 400, muted);
      line(b.date.x, b.date.y + b.date.height, b.date.x + b.date.width, b.date.y + b.date.height);
    } else if (layout === 'table') {
      write(name, b.name, 11);
      line(b.box.x, b.box.y + b.box.height, b.box.x + b.box.width, b.box.y + b.box.height);
    } else if (layout === 'lines') {
      write(name, b.name, 12, 700);
      labelBefore(text.signature, b.signature);
      line(b.signature.x, b.signature.y + b.signature.height, b.signature.x + b.signature.width, b.signature.y + b.signature.height);
      labelBefore(text.date, b.date);
      line(b.date.x, b.date.y + b.date.height, b.date.x + b.date.width, b.date.y + b.date.height);
    }
  });

  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('could not draw the signatures page');
  return { png: new Uint8Array(await blob.arrayBuffer()), plan };
}

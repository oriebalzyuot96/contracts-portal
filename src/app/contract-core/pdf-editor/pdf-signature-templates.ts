import type { PdfRect } from './models/geometry-pdf-rect.model';
import type { PageSize } from './models/page-ops-page-size.model';
import type { SignatureSector } from './types/signature-templates-signature-sector.types';
import type { SignatureStyle } from './types/signature-templates-signature-style.types';
import { SECTORS, SIGNATURE_TEMPLATES } from './constants/signature-templates.constants';
import type { SignatureTemplate } from './models/signature-templates-signature-template.model';
import type { TemplateBlock } from './models/signature-templates-template-block.model';
import type { TemplatePlan } from './models/signature-templates-template-plan.model';
import type { DrawnText } from './models/signature-templates-drawn-text.model';
import type { TemplateText } from './models/signature-templates-template-text.model';
export function templateById(id: string): SignatureTemplate | null {
  return SIGNATURE_TEMPLATES.find(template => template.id === id) ?? null;
}

const MARGIN = 44;
const SIGN = { width: 120, height: 60 };
const DATE = { width: 100, height: 12 };

/**
 * Where everything of a design goes on a page of `size` for `parties` parties, in PDF points from
 * the top left. Right-to-left pages mirror the plan. Parties that would run off the page are left
 * out, so the page never overflows.
 */
export function planTemplate(template: SignatureTemplate, size: PageSize, parties: number, rtl: boolean): TemplatePlan {
  const inner = size.width - MARGIN * 2;
  const style = template.style;
  const headerHeight = style === 'band' ? 92 : style === 'letterhead' ? 104 : style === 'certificate' ? 96 : 70;
  const top = style === 'band' ? 0 : MARGIN;
  const header = { x: style === 'band' ? 0 : MARGIN, y: top, width: style === 'band' ? size.width : inner, height: headerHeight };
  const subtitle = { x: MARGIN, y: top + headerHeight - 22, width: inner, height: 16 };
  const note = { x: MARGIN, y: top + headerHeight + 10, width: inner, height: 30 };
  const start = note.y + note.height + 16;
  const witnessSpace = style === 'witness' ? 110 : 0;
  const bottom = size.height - MARGIN - witnessSpace;
  const blocks: TemplateBlock[] = [];
  const twoColumns = style === 'cards' || style === 'classic' || style === 'certificate' || style === 'witness';
  const gap = 18;

  for (let i = 0; i < parties; i++) {
    let box: PdfRect;
    if (style === 'ledger') {
      const rowHeight = 82;
      box = { x: MARGIN, y: start + 26 + i * rowHeight, width: inner, height: rowHeight };
    } else if (twoColumns) {
      const width = (inner - gap) / 2;
      const height = 182;
      box = { x: MARGIN + (i % 2) * (width + gap), y: start + Math.floor(i / 2) * (height + gap), width, height };
    } else {
      const height = style === 'seal' ? 150 : 132;
      box = { x: MARGIN + (style === 'sidebar' ? 14 : 0), y: start + i * (height + gap), width: inner - (style === 'sidebar' ? 14 : 0), height };
    }
    if (box.y + box.height > bottom) break;
    blocks.push(placeParts(style, box));
  }

  const witnesses =
    style === 'witness'
      ? [0, 1].map(i => ({ x: MARGIN + i * ((inner + gap) / 2), y: size.height - MARGIN - 70, width: (inner - gap) / 2, height: 60 }))
      : [];
  const plan = { title: header, header, subtitle, note, blocks, witnesses };
  return rtl ? mirror(plan, size.width) : plan;
}

function placeParts(style: SignatureStyle, box: PdfRect): TemplateBlock {
  const pad = 12;
  if (style === 'ledger') {
    const col = box.width / 5;
    return {
      box,
      role: { x: box.x + 6, y: box.y + 12, width: col - 12, height: 14 },
      name: { x: box.x + col, y: box.y + 12, width: col * 1.2, height: 14 },
      extra: { x: box.x + col, y: box.y + 32, width: col * 1.2, height: 12 },
      signature: { x: box.x + col * 2.4, y: box.y + 10, ...SIGN },
      date: { x: box.x + col * 4 - 4, y: box.y + 34, ...DATE, width: Math.min(DATE.width, col - 4) },
      seal: null,
    };
  }
  const role = { x: box.x + pad, y: box.y + pad, width: box.width - pad * 2, height: 14 };
  const name = { x: box.x + pad, y: box.y + pad + 18, width: box.width - pad * 2, height: 16 };
  const extra = { x: box.x + pad, y: box.y + pad + 40, width: box.width - pad * 2, height: 12 };
  const narrow = box.width < 300;
  const signature = { x: box.x + pad, y: box.y + (narrow ? 74 : 62), ...SIGN };
  const date = narrow
    ? { x: box.x + pad, y: box.y + box.height - 26, ...DATE }
    : { x: box.x + pad + SIGN.width + 40, y: box.y + 62 + SIGN.height - DATE.height, ...DATE };
  const seal = style === 'seal' ? { x: box.x + box.width - pad - 76, y: box.y + 48, width: 76, height: 76 } : null;
  return { box, role, name, extra, signature, date, seal };
}

function mirror(plan: TemplatePlan, width: number): TemplatePlan {
  const flip = (r: PdfRect): PdfRect => ({ ...r, x: width - r.x - r.width });
  return {
    ...plan,
    header: flip(plan.header),
    title: flip(plan.title),
    subtitle: flip(plan.subtitle),
    note: flip(plan.note),
    witnesses: plan.witnesses.map(flip),
    blocks: plan.blocks.map(b => ({
      box: flip(b.box),
      role: flip(b.role),
      name: flip(b.name),
      extra: flip(b.extra),
      signature: flip(b.signature),
      date: flip(b.date),
      seal: b.seal ? flip(b.seal) : null,
    })),
  };
}

/** The role of party `index`: the sector's roles in order, numbered once they run out. */
export function roleOf(sector: SignatureSector, index: number, lang: 'ar' | 'en'): string {
  const roles = SECTORS[sector].roles;
  const role = roles[index % roles.length][lang];
  return index < roles.length ? role : `${role} ${Math.floor(index / roles.length) + 1}`;
}

/**
 * Draws a design as a PNG at `scale` pixels per point, through a canvas so Arabic joins and runs
 * right to left as the browser writes it. Printed colours: the page is paper in every theme.
 */
export async function drawTemplatePage(
  template: SignatureTemplate,
  size: PageSize,
  names: readonly string[],
  lang: 'ar' | 'en',
  text: TemplateText,
  scale = 2
): Promise<{ png: Uint8Array; plan: TemplatePlan; texts: readonly DrawnText[] }> {
  const canvas = renderTemplate(template, size, names, lang, text, scale);
  const blob = await new Promise<Blob | null>(resolve => canvas.canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('could not draw the signatures page');
  return { png: new Uint8Array(await blob.arrayBuffer()), plan: canvas.plan, texts: canvas.texts };
}

/** A small picture of a design for the gallery. */
export function templateThumbnail(template: SignatureTemplate, lang: 'ar' | 'en', text: TemplateText, names: readonly string[]): string {
  return renderTemplate(template, { width: 595, height: 842 }, names, lang, text, 0.32).canvas.toDataURL('image/png');
}

function renderTemplate(
  template: SignatureTemplate,
  size: PageSize,
  names: readonly string[],
  lang: 'ar' | 'en',
  text: TemplateText,
  scale: number
): { canvas: HTMLCanvasElement; plan: TemplatePlan; texts: DrawnText[] } {
  const rtl = lang === 'ar';
  const texts: DrawnText[] = [];
  const sector = SECTORS[template.sector];
  const style = template.style;
  const plan = planTemplate(template, size, Math.max(1, names.length), rtl);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(size.width * scale);
  canvas.height = Math.round(size.height * scale);
  const g = canvas.getContext('2d');
  if (!g) throw new Error('canvas unavailable');
  g.scale(scale, scale);
  g.direction = rtl ? 'rtl' : 'ltr';
  g.textBaseline = 'middle';
  const family = getComputedStyle(document.body).fontFamily || 'Arial, sans-serif';
  const serif = style === 'certificate' || style === 'classic' ? '"Times New Roman", Georgia, serif' : family;
  const accent = sector.accent;
  const ink = '#1d232b';
  const muted = '#6a7380';
  const rule = '#b9c0c8';
  const tint = mix(accent, 0.08);

  const write = (value: string, r: PdfRect, px: number, opts: { weight?: number; color?: string; align?: 'start' | 'center' | 'end'; font?: string } = {}) => {
    if (value.trim()) texts.push({ text: value, rect: r, size: px, serif: (opts.font ?? family) !== family });
    g.font = `${opts.weight ?? 400} ${px}px ${opts.font ?? family}`;
    g.fillStyle = opts.color ?? ink;
    const align = opts.align ?? 'start';
    if (align === 'center') {
      g.textAlign = 'center';
      g.fillText(value, r.x + r.width / 2, r.y + r.height / 2, r.width);
      return;
    }
    const right = (align === 'start') === rtl;
    g.textAlign = right ? 'right' : 'left';
    g.fillText(value, right ? r.x + r.width : r.x, r.y + r.height / 2, r.width);
  };
  const line = (x1: number, y1: number, x2: number, y2: number, color = rule, width = 0.8, dash: number[] = []) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.setLineDash(dash);
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
    g.setLineDash([]);
  };
  const rect = (r: PdfRect, opts: { fill?: string; stroke?: string; radius?: number; width?: number; dash?: number[] } = {}) => {
    g.beginPath();
    const radius = opts.radius ?? 0;
    if (radius) g.roundRect(r.x, r.y, r.width, r.height, radius);
    else g.rect(r.x, r.y, r.width, r.height);
    if (opts.fill) {
      g.fillStyle = opts.fill;
      g.fill();
    }
    if (opts.stroke) {
      g.strokeStyle = opts.stroke;
      g.lineWidth = opts.width ?? 0.8;
      g.setLineDash(opts.dash ?? []);
      g.stroke();
      g.setLineDash([]);
    }
  };

  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size.width, size.height);

  // Page frame and header, by style.
  const h = plan.header;
  const titleBox = { x: MARGIN, y: h.y + (style === 'band' ? 22 : 8), width: size.width - MARGIN * 2, height: 30 };
  switch (style) {
    case 'classic':
      rect({ x: 22, y: 22, width: size.width - 44, height: size.height - 44 }, { stroke: accent, width: 1.6 });
      rect({ x: 28, y: 28, width: size.width - 56, height: size.height - 56 }, { stroke: accent, width: 0.6 });
      write(sector.title[lang], titleBox, 22, { weight: 700, align: 'center', font: serif, color: accent });
      line(size.width / 2 - 60, h.y + h.height - 30, size.width / 2 + 60, h.y + h.height - 30, accent, 1.2);
      break;
    case 'band':
      rect(h, { fill: accent });
      write(sector.title[lang], titleBox, 22, { weight: 700, color: '#ffffff' });
      write(sector.subtitle[lang], { ...plan.subtitle, y: h.y + 58 }, 11, { color: '#e8eef2' });
      break;
    case 'sidebar':
      rect({ x: rtl ? size.width - 18 : 0, y: 0, width: 18, height: size.height }, { fill: accent });
      write(sector.title[lang], titleBox, 22, { weight: 700, color: accent });
      line(MARGIN, h.y + h.height - 4, size.width - MARGIN, h.y + h.height - 4, accent, 1.4);
      break;
    case 'certificate': {
      rect({ x: 18, y: 18, width: size.width - 36, height: size.height - 36 }, { stroke: accent, width: 2.4 });
      rect({ x: 26, y: 26, width: size.width - 52, height: size.height - 52 }, { stroke: accent, width: 0.7 });
      for (const [cx, cy] of [[26, 26], [size.width - 26, 26], [26, size.height - 26], [size.width - 26, size.height - 26]]) {
        rect({ x: cx - 7, y: cy - 7, width: 14, height: 14 }, { fill: accent });
        rect({ x: cx - 3, y: cy - 3, width: 6, height: 6 }, { fill: '#ffffff' });
      }
      write(sector.title[lang], { ...titleBox, y: titleBox.y + 10 }, 24, { weight: 700, align: 'center', font: serif, color: accent });
      line(size.width / 2 - 90, h.y + h.height - 24, size.width / 2 - 12, h.y + h.height - 24, accent, 0.8);
      line(size.width / 2 + 12, h.y + h.height - 24, size.width / 2 + 90, h.y + h.height - 24, accent, 0.8);
      g.fillStyle = accent;
      g.beginPath();
      g.arc(size.width / 2, h.y + h.height - 24, 4, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'letterhead':
      rect({ x: 0, y: 0, width: size.width, height: 8 }, { fill: accent });
      rect({ x: rtl ? size.width - MARGIN - 44 : MARGIN, y: h.y + 4, width: 44, height: 44 }, { stroke: accent, radius: 8, width: 1.2 });
      write(sector.subtitle[lang], { x: rtl ? MARGIN : MARGIN + 54, y: h.y + 8, width: size.width - MARGIN * 2 - 54, height: 16 }, 12, { weight: 700, color: accent });
      write(`${text.reference}: ____________     ${text.date}: ____ / ____ / ________`, { x: rtl ? MARGIN : MARGIN + 54, y: h.y + 30, width: size.width - MARGIN * 2 - 54, height: 14 }, 9.5, { color: muted });
      line(MARGIN, h.y + 58, size.width - MARGIN, h.y + 58, rule, 0.8);
      write(sector.title[lang], { x: MARGIN, y: h.y + 66, width: size.width - MARGIN * 2, height: 24 }, 18, { weight: 700, align: 'center' });
      break;
    case 'minimal':
      write(sector.title[lang], titleBox, 18, { weight: 300, color: ink });
      line(MARGIN, h.y + 42, MARGIN + 40, h.y + 42, accent, 2);
      break;
    default:
      write(sector.title[lang], titleBox, 21, { weight: 700, color: style === 'ledger' ? ink : accent });
      line(MARGIN, h.y + h.height - 6, size.width - MARGIN, h.y + h.height - 6, style === 'seal' ? accent : rule, style === 'seal' ? 1.4 : 0.8);
  }
  if (style !== 'band' && style !== 'letterhead') {
    write(sector.subtitle[lang], plan.subtitle, 10.5, { color: muted, align: style === 'classic' || style === 'certificate' ? 'center' : 'start' });
  }
  write(sector.note[lang], plan.note, 10, { color: muted, align: style === 'classic' || style === 'certificate' ? 'center' : 'start' });

  // The ledger's header row.
  if (style === 'ledger' && plan.blocks.length) {
    const first = plan.blocks[0].box;
    const head = { x: first.x, y: first.y - 26, width: first.width, height: 26 };
    rect(head, { fill: accent });
    const col = head.width / 5;
    // Column starts match placeParts' ledger columns: role, name, signature, date.
    const columns: [string, number, number][] = [
      [text.role, 0, 1],
      [text.name, 1, 1.4],
      [text.signature, 2.4, 1.6],
      [text.date, 4, 1],
    ];
    for (const [label, from, span] of columns) {
      const x = rtl ? head.x + head.width - (from + span) * col : head.x + from * col;
      write(label, { x: x + 6, y: head.y, width: span * col - 12, height: head.height }, 9.5, { weight: 700, color: '#ffffff' });
    }
  }

  // Each party.
  plan.blocks.forEach((block, index) => {
    const b = block.box;
    switch (style) {
      case 'cards':
        rect(b, { stroke: rule, radius: 10, fill: '#ffffff' });
        rect({ x: b.x, y: b.y, width: b.width, height: 4 }, { fill: accent, radius: 2 });
        break;
      case 'classic':
      case 'certificate':
        rect(b, { stroke: mix(accent, 0.45), width: 0.8 });
        break;
      case 'band':
        rect({ x: b.x, y: b.y, width: b.width, height: 26 }, { fill: tint });
        line(b.x, b.y + b.height, b.x + b.width, b.y + b.height, rule);
        break;
      case 'sidebar':
      case 'minimal':
        line(b.x, b.y + b.height, b.x + b.width, b.y + b.height, rule, style === 'minimal' ? 0.5 : 0.8);
        break;
      case 'ledger':
        if (index % 2 === 1) rect(b, { fill: tint });
        line(b.x, b.y + b.height, b.x + b.width, b.y + b.height, rule);
        break;
      case 'seal':
      case 'letterhead':
        rect(b, { stroke: rule, radius: 6 });
        rect({ x: rtl ? b.x + b.width - 4 : b.x, y: b.y, width: 4, height: b.height }, { fill: accent });
        break;
      case 'witness':
        rect(b, { stroke: rule, radius: 8, fill: '#ffffff' });
        break;
    }
    write(roleOf(template.sector, index, lang), block.role, 10.5, { weight: 700, color: accent });
    write(names[index] ?? '', block.name, 12.5, { weight: 600 });
    write(`${sector.extra[lang]}: ______________________`, block.extra, 9, { color: muted });
    const s = block.signature;
    line(s.x, s.y + s.height, s.x + s.width, s.y + s.height, ink, 0.9);
    write(text.signature, { x: s.x, y: s.y + s.height + 2, width: s.width, height: 11 }, 8.5, { color: muted });
    const d = block.date;
    line(d.x, d.y + d.height, d.x + d.width, d.y + d.height, ink, 0.9);
    write(text.date, { x: d.x, y: d.y + d.height + 2, width: d.width, height: 11 }, 8.5, { color: muted });
    if (block.seal) {
      g.strokeStyle = mix(accent, 0.6);
      g.lineWidth = 1;
      g.setLineDash([3, 3]);
      g.beginPath();
      g.arc(block.seal.x + block.seal.width / 2, block.seal.y + block.seal.height / 2, block.seal.width / 2, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      write(text.seal, block.seal, 9, { color: mix(accent, 0.7), align: 'center' });
    }
  });

  for (const [i, w] of plan.witnesses.entries()) {
    write(`${text.witness} ${i + 1}`, { x: w.x, y: w.y, width: w.width, height: 14 }, 10, { weight: 700, color: accent });
    line(w.x, w.y + 42, w.x + w.width * 0.6, w.y + 42, ink, 0.8);
    write(`${text.name} / ${text.signature}`, { x: w.x, y: w.y + 46, width: w.width, height: 11 }, 8.5, { color: muted });
  }
  return { canvas, plan, texts };
}

/** The accent mixed with white: `amount` 0 is white, 1 the accent. */
function mix(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const channel = (shift: number) => Math.round(255 + (((n >> shift) & 255) - 255) * amount);
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}

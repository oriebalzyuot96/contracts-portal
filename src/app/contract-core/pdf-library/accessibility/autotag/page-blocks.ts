/**
 * Text blocks in reading order as elements: headings, paragraphs, and lists (a line starting with
 * a label opens a list item; following lines indented from the label continue it).
 */
import { StructureType } from '../../enums/structure-type.enum';
import type { TextLine } from '../../types/content-text.types';
import { TextDirection } from '../../enums/content-text-direction.enum';
import type { Rect } from '../../page';
import type { PageScan, PlannedElement } from '../../types/accessibility-autotag.types';
import type { ClassifiedBlock } from '../../types/accessibility-analysis.types';
import type { ListLabelKind } from '../../enums/accessibility-list-label-kind.enum';
import { listLabel } from './lists';
import { toView } from './page-scan';
import { countScripts } from './script';
import { lineSize } from './tables';
import type { Leaf } from '../../models/accessibility-leaf.model';
import type { BlockElements } from '../../models/accessibility-block-elements.model';
import type { OpenItem } from '../../models/accessibility-open-item.model';

const HEADINGS = [
  StructureType.Heading1,
  StructureType.Heading2,
  StructureType.Heading3,
  StructureType.Heading4,
  StructureType.Heading5,
  StructureType.Heading6,
];

export const headingRole = (level: number) => HEADINGS[Math.max(1, Math.min(6, level)) - 1];

export const isHeading = (role: StructureType) => HEADINGS.includes(role);

export const element = (role: StructureType, text = ''): PlannedElement => ({
  role,
  kids: [],
  text,
});

const glyphsOf = (line: TextLine, from = 0, to = line.text.length) =>
  line.charGlyphs.slice(from, to).filter((g, k, all) => g >= 0 && all[k - 1] !== g);

function union(a: Rect | null, b: Rect): Rect {
  if (!a) return b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/** Whether a line is mostly Arabic, or null for a line without letters. */
function scriptOf(text: string): boolean | null {
  const counts = countScripts(text);
  return counts.arabic || counts.latin ? counts.arabic >= counts.latin : null;
}
function leadingEdge(scan: PageScan, line: TextLine): number {
  const box = toView(scan, line.bbox);
  return line.dir === TextDirection.Rtl ? box.x + box.width : box.x;
}

/** Elements for the blocks of a page; heading levels come from the document-wide styles. */
export function blockElements(
  scan: PageScan,
  blocks: readonly ClassifiedBlock[],
  levels: ReadonlyMap<string, number>
): BlockElements {
  const elements: { element: PlannedElement; box: Rect }[] = [];
  const leaves: Leaf[] = [];
  let list: { element: PlannedElement; kind: ListLabelKind; box: Rect } | null = null;
  const leaf = (role: StructureType, glyphs: number[], text: string, extra?: Partial<Leaf>) => {
    const made: Leaf = { element: element(role, text), glyphs, cell: false, ...extra };
    leaves.push(made);
    return made;
  };

  for (const classified of blocks) {
    const { block } = classified;
    const level = classified.headingStyle ? levels.get(classified.headingStyle) : undefined;
    if (level) {
      const text = block.lines.map(l => l.text.trim()).join(' ');
      const heading = leaf(
        headingRole(level),
        block.lines.flatMap(l => glyphsOf(l)),
        text
      );
      heading.element.top = block.bbox.y + block.bbox.height;
      elements.push({ element: heading.element, box: classified.box });
      list = null;
      continue;
    }
    let paragraph: { leaf: Leaf; box: Rect; arabic: boolean | null } | null = null;
    let item: OpenItem | null = null;
    for (const line of block.lines) {
      const box = toView(scan, line.bbox);
      const label = listLabel(line.text);
      const size = lineSize(scan, line);
      if (label) {
        paragraph = null;
        if (!list || list.kind !== label.kind) {
          list = { element: element(StructureType.List), kind: label.kind, box };
          elements.push({ element: list.element, box });
        }
        const entry = elements.find(e => e.element === list!.element)!;
        entry.box = union(entry.box, box);
        const li = element(StructureType.ListItem, line.text.trim());
        const body = leaf(
          StructureType.ListBody,
          glyphsOf(line, label.length),
          line.text.slice(label.length).trim()
        );
        const labelText = line.text.slice(0, label.length).trim();
        const lbl = leaf(StructureType.Label, glyphsOf(line, 0, label.length), labelText, {
          label: { body, text: labelText },
        });
        li.kids.push(lbl.element, body.element);
        list.element.kids.push(li);
        item = { body, edge: leadingEdge(scan, line), size };
        continue;
      }
      if (item && Math.abs(leadingEdge(scan, line) - item.edge) > 0.5 * item.size) {
        item.body.glyphs.push(...glyphsOf(line));
        item.body.element.text += ` ${line.text.trim()}`;
        const entry = elements.find(e => e.element === list?.element);
        if (entry) entry.box = union(entry.box, box);
        continue;
      }
      item = null;
      list = null;
      const arabic = scriptOf(line.text);
      if (paragraph && arabic !== null && paragraph.arabic !== null && arabic !== paragraph.arabic)
        paragraph = null;
      if (paragraph) {
        paragraph.arabic ??= arabic;
        paragraph.leaf.glyphs.push(...glyphsOf(line));
        paragraph.leaf.element.text += ` ${line.text.trim()}`;
        const entry = elements.find(e => e.element === paragraph!.leaf.element)!;
        entry.box = union(entry.box, box);
      } else {
        paragraph = {
          leaf: leaf(StructureType.Paragraph, glyphsOf(line), line.text.trim()),
          box,
          arabic,
        };
        elements.push({ element: paragraph.leaf.element, box });
      }
    }
  }
  return { elements, leaves };
}

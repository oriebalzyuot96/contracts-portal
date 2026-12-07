/**
 * Wraps a page's painted runs in marked content: `/Tag <</MCID n>> BDC ... EMC` for runs of an
 * element and `/Artifact <</Type ...>> BDC ... EMC` for artifacts. Neighbouring runs of one
 * element share a sequence when nothing between them opens or closes a text object, a graphics
 * state or marked content. Old MCID sequences are dropped; every other operator is kept as it was.
 */
import type { PdfContext } from '../../context';
import type { ContentOp } from '../../types/content-lexer.types';
import { PdfDict, PdfName, PdfNumber } from '../../objects';
import type { PageScan, PlannedElement } from '../../types/accessibility-autotag.types';
import { ArtifactReason } from '../../enums/accessibility-autotag-report.enum';
import type { RewrittenContent } from '../../models/accessibility-rewritten-content.model';
import type { Group } from '../../models/accessibility-group.model';

const BARRIERS = new Set(['BT', 'ET', 'BMC', 'BDC', 'EMC', 'q', 'Q', 'BI', 'Do']);

const ARTIFACT_TYPE: Record<ArtifactReason, string> = {
  [ArtifactReason.HeaderFooter]: 'Pagination',
  [ArtifactReason.PageNumber]: 'Pagination',
  [ArtifactReason.RepeatedImage]: 'Pagination',
  [ArtifactReason.Decoration]: 'Layout',
  [ArtifactReason.FormXObject]: 'Layout',
  [ArtifactReason.Background]: 'Background',
};

function canJoin(
  ops: readonly ContentOp[],
  from: number,
  to: number,
  drop: ReadonlySet<number>
): boolean {
  for (let i = from + 1; i < to; i++) if (BARRIERS.has(ops[i].op) || drop.has(i)) return false;
  return true;
}

export function rewriteContent(
  context: PdfContext,
  scan: PageScan,
  owners: ReadonlyMap<number, PlannedElement>,
  artifacts: ReadonlyMap<number, ArtifactReason>
): RewrittenContent {
  const wrapped = scan.atoms
    .map((atom, index) => ({ atom, index }))
    .filter(({ index }) => owners.has(index) || artifacts.has(index))
    .sort((a, b) => a.atom.start - b.atom.start);
  const groups: Group[] = [];
  for (const { atom, index } of wrapped) {
    const owner = owners.get(index) ?? null;
    const reason = owner ? null : (artifacts.get(index) ?? null);
    const last = groups[groups.length - 1];
    if (
      last &&
      last.owner === owner &&
      last.reason === reason &&
      canJoin(scan.ops, last.end, atom.start, scan.dropOps)
    ) {
      last.end = atom.end;
      last.atoms.push(index);
    } else groups.push({ start: atom.start, end: atom.end, owner, reason, atoms: [index] });
  }
  const before = new Map<number, ContentOp>();
  const after = new Set<number>();
  const mcids = new Map<number, number>();
  const ownerList: PlannedElement[] = [];
  for (const group of groups) {
    const properties = new PdfDict(context);
    let tag: string;
    if (group.owner) {
      const mcid = ownerList.length;
      ownerList.push(group.owner);
      group.atoms.forEach(atom => mcids.set(atom, mcid));
      properties.set('MCID', PdfNumber.of(mcid));
      tag = group.owner.role;
    } else {
      properties.set('Type', PdfName.of(ARTIFACT_TYPE[group.reason!]));
      tag = 'Artifact';
    }
    before.set(group.start, { op: 'BDC', operands: [PdfName.of(tag), properties] });
    after.add(group.end);
  }
  const ops: ContentOp[] = [];
  scan.ops.forEach((op, i) => {
    const open = before.get(i);
    if (open) ops.push(open);
    if (!scan.dropOps.has(i)) ops.push(op);
    if (after.has(i)) ops.push({ op: 'EMC', operands: [] });
  });
  return { ops, mcids, owners: ownerList };
}

/** The operators other than marked content, as text: what must not change when tagging. */
export function paintingOps(ops: readonly ContentOp[]): ContentOp[] {
  return ops.filter(op => op.op !== 'BDC' && op.op !== 'BMC' && op.op !== 'EMC');
}

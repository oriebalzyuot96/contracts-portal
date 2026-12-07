import { PdfEncryptedError, PdfLimitError, PdfParseError } from '@contract-core/pdf-library';
import { RepairFailure } from '../../enums/repair-failure.enum';
import { RepairKind } from '../../enums/repair-kind.enum';
import { RepairOutcome } from '../../enums/repair-outcome.enum';
import type { RepairEvidence, RepairItem, RepairReport } from '../../types/repair.types';
import { REPAIR_MESSAGE_KEYS } from '../../constants/repair.constants';

/** The loader reports repairs as English sentences; these patterns sort them into kinds. */
const MESSAGE_KINDS: readonly (readonly [RegExp, RepairKind])[] = [
  [/cross-reference|xref/i, RepairKind.RebuiltIndex],
  [/no %PDF header/i, RepairKind.MissingHeader],
  [/not at its indexed offset/i, RepairKind.MisplacedObjects],
  [/length/i, RepairKind.StreamLengths],
];

const ORDER: readonly RepairKind[] = [
  RepairKind.Truncated,
  RepairKind.RebuiltIndex,
  RepairKind.MissingHeader,
  RepairKind.JunkBeforeHeader,
  RepairKind.MisplacedObjects,
  RepairKind.StreamLengths,
  RepairKind.Other,
];

const END_MARKER = [0x25, 0x25, 0x45, 0x4f, 0x46];
const END_MARKER_WINDOW = 1024;

/** Whether `%%EOF` is within the last kilobyte, where every reader looks for it. */
export function hasEndMarker(bytes: Uint8Array): boolean {
  const from = Math.max(0, bytes.length - END_MARKER_WINDOW);
  for (let at = bytes.length - END_MARKER.length; at >= from; at--) {
    if (END_MARKER.every((byte, offset) => bytes[at + offset] === byte)) return true;
  }
  return false;
}

function kindOf(message: string): RepairKind {
  return MESSAGE_KINDS.find(([pattern]) => pattern.test(message))?.[1] ?? RepairKind.Other;
}

/** The repairs made to a file, one entry per kind, the most serious first. */
export function describeRepairs(evidence: RepairEvidence): RepairItem[] {
  const counts = new Map<RepairKind, number>();
  const add = (kind: RepairKind): void => void counts.set(kind, (counts.get(kind) ?? 0) + 1);
  evidence.messages.forEach(message => add(kindOf(message)));
  if (evidence.headerOffset > 0) add(RepairKind.JunkBeforeHeader);
  if (!evidence.hasEndMarker) add(RepairKind.Truncated);
  return ORDER.filter(kind => counts.has(kind)).map(kind => ({
    kind,
    messageKey: REPAIR_MESSAGE_KEYS[kind],
    count: counts.get(kind) ?? 0,
  }));
}

export function repairReportOf(evidence: RepairEvidence): RepairReport {
  const items = describeRepairs(evidence);
  return {
    outcome: items.length ? RepairOutcome.Repaired : RepairOutcome.Intact,
    items,
    failure: null,
  };
}

/** Why the loader gave up, in terms the person can act on. */
export function repairFailureOf(error: unknown): RepairFailure {
  if (error instanceof PdfEncryptedError) return RepairFailure.Protected;
  if (error instanceof PdfLimitError) return RepairFailure.Unsafe;
  if (error instanceof PdfParseError && /not a pdf/i.test(error.message))
    return RepairFailure.NotPdf;
  return RepairFailure.Damaged;
}

export function unrepairableReport(error: unknown): RepairReport {
  return { outcome: RepairOutcome.Unrepairable, items: [], failure: repairFailureOf(error) };
}

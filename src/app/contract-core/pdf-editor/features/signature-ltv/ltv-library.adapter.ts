import { InjectionToken } from '@angular/core';
import {
  ImprintStatus,
  LtvLevel,
  ltvReport,
  LtvSignatureKind,
} from '@contract-core/pdf-library/ltv';
import type { LtvSignatureReport } from '@contract-core/pdf-library/ltv';
import { LtvEntryKind } from '../../enums/signature-ltv-ltv-entry-kind.enum';
import { LtvStanding } from '../../enums/signature-ltv-ltv-standing.enum';
import { TimestampCheck } from '../../enums/signature-ltv-timestamp-check.enum';
import type { LtvLibrary, LtvTimestamp, SignatureLtvInfo } from '../../types/signature-ltv.types';

const KINDS: Readonly<Record<LtvSignatureKind, LtvEntryKind>> = {
  [LtvSignatureKind.Signature]: LtvEntryKind.Signature,
  [LtvSignatureKind.DocumentTimestamp]: LtvEntryKind.DocumentTimestamp,
  [LtvSignatureKind.Unsigned]: LtvEntryKind.Unsigned,
};

const STANDINGS: Readonly<Record<LtvLevel, LtvStanding>> = {
  [LtvLevel.Basic]: LtvStanding.Basic,
  [LtvLevel.Timestamped]: LtvStanding.Timestamped,
  [LtvLevel.LongTerm]: LtvStanding.LongTerm,
  [LtvLevel.Archival]: LtvStanding.Archival,
};

const CHECKS: Readonly<Record<ImprintStatus, TimestampCheck>> = {
  [ImprintStatus.Match]: TimestampCheck.Matches,
  [ImprintStatus.Mismatch]: TimestampCheck.DoesNotMatch,
  [ImprintStatus.UnsupportedDigest]: TimestampCheck.NotChecked,
  [ImprintStatus.NotChecked]: TimestampCheck.NotChecked,
};

function timestampOf(report: LtvSignatureReport): LtvTimestamp | null {
  const timestamp = report.timestamp;
  if (!timestamp) return null;
  const certificate = timestamp.info.tsaCertificate;
  return {
    time: timestamp.info.genTime ?? null,
    authority: certificate?.commonName ?? certificate?.organization ?? '',
    check: CHECKS[timestamp.imprint],
  };
}

function infoOf(report: LtvSignatureReport): SignatureLtvInfo {
  const { revocation } = report;
  return {
    fieldName: report.fieldName,
    kind: KINDS[report.kind],
    timestamp: timestampOf(report),
    documentTimestampAt: report.coveredByDocumentTimestampAt ?? null,
    revocation: {
      embedded: report.hasRevocationData,
      ocspResponses: revocation.vriOcsps + revocation.cmsOcsps,
      revocationLists: revocation.vriCrls + revocation.cmsCrls,
    },
    standing: STANDINGS[report.level],
    incomplete: report.problems.length > 0,
  };
}

/** The timestamp and revocation report of `core/pdf/ltv`. */
export const LIBRARY_LTV: LtvLibrary = {
  read: async bytes => (await ltvReport(bytes)).signatures.map(infoOf),
};

export const PDF_LTV_LIBRARY = new InjectionToken<LtvLibrary | null>('PDF_LTV_LIBRARY', {
  providedIn: 'root',
  factory: () => LIBRARY_LTV,
});

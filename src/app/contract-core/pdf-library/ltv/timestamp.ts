/** Reads RFC 3161 timestamp tokens (CMS SignedData over a TSTInfo) and checks their imprint. */
import { findSignerCertificate, parseSignedData } from '../signatures/cms';
import type { SignedData } from '../types/signatures-cms.types';
import {
  child,
  expectUniversal,
  isContext,
  isUniversal,
  parseDer,
  readBoolean,
  readOctetString,
  readOid,
  readSmallInteger,
  readTime,
  sameBytes,
  Tag,
} from '../signatures/der';
import { Asn1Error, CmsFormatError } from '../signatures/errors';
import { HASH_BY_OID, OID } from '../constants/signatures-2.constants';
import { digest } from '../signatures/digest';
import { readAlgorithmIdentifier, summarizeCertificate } from '../signatures/x509';
import { accuracyMs, integerHex } from './der-helpers';
import { ImprintStatus } from '../enums/ltv-imprint-status.enum';
import { LtvErrorCode } from '../enums/ltv-error-code.enum';
import { type TimestampKind } from '../enums/ltv-timestamp-kind.enum';
import { PdfLtvError } from './ltv.errors';
import { LTV_LIMITS } from '../constants/ltv.constants';
import type { TimestampReport, TimestampTokenInfo } from '../types/ltv.types';

function readTstInfo(bytes: Uint8Array, signedData: SignedData): TimestampTokenInfo {
  const node = expectUniversal(parseDer(bytes), Tag.Sequence, 'TSTInfo');
  const version = readSmallInteger(child(node, 0, 'TSTInfo version'));
  const policy = readOid(child(node, 1, 'TSA policy'));
  const imprint = expectUniversal(child(node, 2, 'messageImprint'), Tag.Sequence, 'messageImprint');
  const hashAlgorithmOid = readAlgorithmIdentifier(child(imprint, 0, 'imprint algorithm')).oid;
  const messageImprint = readOctetString(child(imprint, 1, 'imprint'));
  const serialNumber = integerHex(child(node, 3, 'serial number'));
  const genTimeNode = child(node, 4, 'genTime');
  const genTime = isUniversal(genTimeNode, Tag.GeneralizedTime) ? readTime(genTimeNode) : undefined;
  let accuracy: number | undefined;
  let ordering = false;
  let nonce: string | undefined;
  for (const extra of node.children.slice(5)) {
    if (isUniversal(extra, Tag.Sequence)) accuracy = accuracyMs(extra);
    else if (isUniversal(extra, Tag.Boolean)) ordering = readBoolean(extra);
    else if (isUniversal(extra, Tag.Integer)) nonce = integerHex(extra);
    else if (!isContext(extra, 0) && !isContext(extra, 1)) {
      throw new CmsFormatError('Unexpected element in TSTInfo');
    }
  }
  const signer = signedData.signerInfos[0];
  const certificate = signer ? findSignerCertificate(signedData, signer) : undefined;
  return {
    version,
    policy,
    hashAlgorithmOid,
    hashName: HASH_BY_OID[hashAlgorithmOid],
    messageImprint,
    serialNumber,
    genTime,
    accuracyMs: accuracy,
    ordering,
    nonce,
    tsaCertificate: certificate ? summarizeCertificate(certificate) : undefined,
    certificateCount: signedData.certificates.length,
  };
}

/**
 * Parses a timestamp token (a ContentInfo; trailing zero padding is ignored). Throws
 * {@link PdfLtvError} with `InvalidToken` for anything that is not one.
 */
export function parseTimestampToken(token: Uint8Array): TimestampTokenInfo {
  if (token.length > LTV_LIMITS.maxTokenBytes) {
    throw new PdfLtvError(LtvErrorCode.InvalidToken, 'The timestamp token is too large');
  }
  try {
    const signedData = parseSignedData(token);
    if (signedData.encapsulatedContentType !== OID.tstInfo || !signedData.encapsulatedContent) {
      throw new CmsFormatError('The CMS content is not a TSTInfo');
    }
    return readTstInfo(signedData.encapsulatedContent, signedData);
  } catch (error) {
    if (error instanceof Asn1Error || error instanceof CmsFormatError) {
      throw new PdfLtvError(
        LtvErrorCode.InvalidToken,
        `Not an RFC 3161 timestamp token: ${error.message}`
      );
    }
    throw error;
  }
}

/** Like {@link parseTimestampToken}, but undefined instead of an error. */
export function tryParseTimestampToken(token: Uint8Array): TimestampTokenInfo | undefined {
  try {
    return parseTimestampToken(token);
  } catch (error) {
    if (error instanceof PdfLtvError) return undefined;
    throw error;
  }
}

/** Compares the token's message imprint with the digest of `parts` (joined). */
export async function checkImprint(
  info: TimestampTokenInfo,
  ...parts: Uint8Array[]
): Promise<ImprintStatus> {
  if (!info.hashName) return ImprintStatus.UnsupportedDigest;
  const actual = await digest(info.hashName, parts);
  return sameBytes(actual, info.messageImprint) ? ImprintStatus.Match : ImprintStatus.Mismatch;
}

/** A parsed token with its imprint checked against `parts` (not checked when none are given). */
export async function reportTimestamp(
  kind: TimestampKind,
  info: TimestampTokenInfo,
  parts: readonly Uint8Array[] | undefined
): Promise<TimestampReport> {
  const imprint = parts ? await checkImprint(info, ...parts) : ImprintStatus.NotChecked;
  return { kind, info, imprint };
}

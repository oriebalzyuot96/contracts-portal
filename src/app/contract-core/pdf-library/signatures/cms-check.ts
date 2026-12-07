/**
 * Checks of one CMS SignedData: message digest, signature value, the certificate chain it
 * carries (each link's signature, not trust), the signer certificate's validity and key usage,
 * and a signature timestamp.
 */
import { findSignerCertificate, parseTimestampToken } from './cms';
import type { SignedData } from '../types/signatures-cms.types';
import { sameBytes } from './der';
import { digest } from './digest';
import { ChainLinkStatus } from '../enums/signatures-chain-link-status.enum';
import { HashName } from '../enums/signatures-hash-name.enum';
import { KeyUsage } from '../enums/signatures-key-usage.enum';
import { SignatureCheckOutcome } from '../enums/signatures-signature-check-outcome.enum';
import { SignatureProblemCode } from '../enums/signatures-signature-problem-code.enum';
import { SignatureWarningCode } from '../enums/signatures-signature-warning-code.enum';
import { SIGNATURE_LIMITS } from '../constants/signatures.constants';
import { HASH_BY_OID } from '../constants/signatures-2.constants';
import { ReportBuilder } from './report-builder';
import type { ChainLink, CmsCheck, TimestampReport } from '../types/signatures-verify.types';
import { verifySignature } from './webcrypto';
import type { SignatureCheck } from '../types/signatures-webcrypto.types';
import { isIssuedBy, isSelfIssued, summarizeCertificate } from './x509';
import type { Certificate } from '../types/signatures-x509.types';

const CHAIN_STATUS: Readonly<Record<SignatureCheckOutcome, ChainLinkStatus>> = {
  [SignatureCheckOutcome.Valid]: ChainLinkStatus.Valid,
  [SignatureCheckOutcome.Invalid]: ChainLinkStatus.Invalid,
  [SignatureCheckOutcome.Unsupported]: ChainLinkStatus.Unsupported,
};

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Message digest and signature value of the first SignerInfo, over `detached` when there is no content. */
export async function checkSignedData(
  sd: SignedData,
  detached: readonly Uint8Array[] | null,
  out: ReportBuilder,
  what = 'signature'
): Promise<CmsCheck> {
  const result: CmsCheck = {
    digest: null,
    signature: null,
    indeterminate: false,
    weak: false,
    certificateMismatch: false,
  };
  const weak = (message: string) => {
    result.weak = true;
    out.problem(SignatureProblemCode.WeakAlgorithm, message);
  };
  const signer = sd.signerInfos[0];
  if (!signer) {
    out.problem(SignatureProblemCode.NoSigner, `The ${what} CMS has no SignerInfo`);
    result.indeterminate = true;
    return result;
  }
  if (sd.signerInfos.length > 1)
    out.warn(
      SignatureWarningCode.MultipleSigners,
      `The ${what} CMS has ${sd.signerInfos.length} signers; only the first is checked`
    );
  result.signerInfo = signer;
  const hash = HASH_BY_OID[signer.digestAlgorithm.oid];
  result.digestAlgorithm = hash ?? signer.digestAlgorithm.oid;
  const cert = findSignerCertificate(sd, signer);
  result.signer = cert;
  if (!hash) {
    out.problem(
      SignatureProblemCode.UnsupportedAlgorithm,
      `Digest algorithm ${signer.digestAlgorithm.oid} is not supported`
    );
    result.indeterminate = true;
    return result;
  }
  if (hash === HashName.Sha1)
    weak(`The ${what} digest is SHA-1, which is no longer considered secure`);
  const content = sd.encapsulatedContent ? [sd.encapsulatedContent] : detached;
  if (!content) {
    out.problem(
      SignatureProblemCode.CmsUnreadable,
      `The ${what} CMS has neither content nor a detached document`
    );
    result.digest = false;
    return result;
  }
  let signedData: Uint8Array;
  if (signer.signedAttributesDer) {
    if (signer.berSignedAttributes)
      out.warn(
        SignatureWarningCode.BerSignedAttributes,
        'The signed attributes use an indefinite BER length; the re-encoding checked may differ from what was signed'
      );
    if (!signer.messageDigest) {
      out.problem(
        SignatureProblemCode.MessageDigestMissing,
        `The ${what} has signed attributes but no messageDigest`
      );
      result.digest = false;
    } else {
      result.digest = sameBytes(signer.messageDigest, await digest(hash, content));
      if (!result.digest)
        out.problem(
          SignatureProblemCode.DigestMismatch,
          `The ${what}'s message digest does not match the signed data`
        );
    }
    if (signer.contentType && signer.contentType !== sd.encapsulatedContentType) {
      out.warn(
        SignatureWarningCode.ContentTypeAttributeMismatch,
        'The contentType attribute differs from the encapsulated content type'
      );
    }
    signedData = signer.signedAttributesDer;
  } else {
    signedData = content.length === 1 ? content[0] : concat(content);
  }
  if (!cert) {
    out.problem(
      SignatureProblemCode.SignerCertificateMissing,
      `The ${what} CMS does not carry the signer's certificate`
    );
    result.indeterminate = true;
    return result;
  }
  const check: SignatureCheck = await verifySignature(
    cert,
    signer.signatureAlgorithm,
    hash,
    signer.signature,
    signedData
  );
  result.signatureAlgorithm = check.algorithm;
  if (check.outcome === SignatureCheckOutcome.Unsupported) {
    out.problem(
      SignatureProblemCode.UnsupportedAlgorithm,
      `The ${what} algorithm cannot be checked: ${check.reason}`
    );
    result.indeterminate = true;
  } else {
    result.signature = check.outcome === SignatureCheckOutcome.Valid;
    if (!result.signature)
      out.problem(
        SignatureProblemCode.SignatureInvalid,
        `The ${what} value does not verify with the signer's public key`
      );
    if (check.hash === HashName.Sha1 && hash !== HashName.Sha1)
      weak(`The ${what} algorithm uses SHA-1`);
  }
  if (cert.rsaModulusBits !== undefined && cert.rsaModulusBits < SIGNATURE_LIMITS.minRsaModulusBits)
    weak(
      `The ${what} key is RSA ${cert.rsaModulusBits} bits; at least ${SIGNATURE_LIMITS.minRsaModulusBits} are expected`
    );
  const bound = signer.signingCertificate;
  const boundHash = bound ? HASH_BY_OID[bound.hashOid] : undefined;
  if (
    bound &&
    boundHash &&
    !sameBytes(bound.certificateHash, await digest(boundHash, [cert.der]))
  ) {
    result.certificateMismatch = true;
    out.problem(
      SignatureProblemCode.SigningCertificateMismatch,
      `The signing-certificate attribute of the ${what} names another certificate than the one that signed it`
    );
  }
  return result;
}

export async function buildChain(
  sd: SignedData,
  signer: Certificate,
  out: ReportBuilder
): Promise<ChainLink[]> {
  const chain: ChainLink[] = [];
  const used = new Set<Certificate>([signer]);
  let current: Certificate | undefined = signer;
  while (current && chain.length < SIGNATURE_LIMITS.maxCertificates) {
    const cert: Certificate = current;
    const selfIssued = isSelfIssued(cert);
    const issuer = selfIssued
      ? cert
      : sd.certificates.find(c => !used.has(c) && isIssuedBy(cert, c));
    let issuerSignature = ChainLinkStatus.IssuerNotPresent;
    if (issuer) {
      const check = await verifySignature(
        issuer,
        cert.signatureAlgorithm,
        undefined,
        cert.signatureValue,
        cert.tbs
      );
      issuerSignature = CHAIN_STATUS[check.outcome];
      if (check.outcome === SignatureCheckOutcome.Invalid)
        out.warn(
          SignatureWarningCode.ChainLinkInvalid,
          `The certificate "${cert.subject}" is not signed by the key of "${issuer.subject}"`
        );
    }
    chain.push({ certificate: summarizeCertificate(cert), issuerSignature });
    if (selfIssued || !issuer) break;
    used.add(issuer);
    current = issuer;
  }
  const last = chain[chain.length - 1];
  if (last && !last.certificate.selfIssued)
    out.warn(
      SignatureWarningCode.ChainIncomplete,
      'The CMS does not carry the chain up to a self-signed root'
    );
  return chain;
}

export function checkCertificateUse(
  cert: Certificate,
  at: Date | undefined,
  out: ReportBuilder
): void {
  if (at && ((cert.notBefore && at < cert.notBefore) || (cert.notAfter && at > cert.notAfter))) {
    out.warn(
      SignatureWarningCode.CertificateNotValidAtSigningTime,
      "The signing time falls outside the signer certificate's validity period"
    );
  }
  if (
    cert.keyUsage &&
    !cert.keyUsage.includes(KeyUsage.DigitalSignature) &&
    !cert.keyUsage.includes(KeyUsage.NonRepudiation)
  ) {
    out.warn(
      SignatureWarningCode.KeyUsageNotForSigning,
      'The signer certificate key usage allows neither digitalSignature nor nonRepudiation'
    );
  }
}

export async function checkTimestamp(
  token: Uint8Array,
  signatureValue: Uint8Array,
  out: ReportBuilder
): Promise<TimestampReport | undefined> {
  const sd = parseTimestampToken(token);
  if (!sd?.tstInfo) {
    out.warn(
      SignatureWarningCode.TimestampUnreadable,
      'The signature timestamp token could not be read'
    );
    return undefined;
  }
  const imprintHash = HASH_BY_OID[sd.tstInfo.hashAlgorithm.oid];
  const imprintMatches =
    !!imprintHash &&
    sameBytes(sd.tstInfo.messageImprint, await digest(imprintHash, [signatureValue]));
  if (!imprintMatches)
    out.warn(
      SignatureWarningCode.TimestampImprintMismatch,
      'The timestamp does not cover this signature value'
    );
  const inner = new ReportBuilder();
  const check = await checkSignedData(sd, null, inner, 'timestamp');
  const signatureValid =
    check.signature === null ? null : check.signature && check.digest !== false;
  if (signatureValid === false)
    out.warn(
      SignatureWarningCode.TimestampSignatureInvalid,
      "The timestamp authority's signature does not verify"
    );
  return {
    genTime: sd.tstInfo.genTime,
    reliable: imprintMatches && signatureValid === true && !check.certificateMismatch,
    imprintMatches,
    signatureValid,
    authority: check.signer ? summarizeCertificate(check.signer) : undefined,
  };
}

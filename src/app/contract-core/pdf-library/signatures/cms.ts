/** Reads CMS SignedData (RFC 5652) as PDF signatures carry it: detached, or with TSTInfo content. */
import type {
  CmsAttribute,
  EssCertificateId,
  SignedData,
  SignerIdentifier,
  SignerInfo,
  TstInfo,
} from '../types/signatures-cms.types';
import {
  child,
  content,
  encoding,
  expectUniversal,
  isContext,
  isUniversal,
  parseDer,
  readOctetString,
  readOid,
  readSmallInteger,
  readTime,
  readUnsignedIntegerBytes,
  sameBytes,
  Tag,
} from './der';
import type { DerNode } from '../types/signatures-der.types';
import { Asn1Error, CmsFormatError } from './errors';
import { SIGNATURE_LIMITS } from '../constants/signatures.constants';
import { OID } from '../constants/signatures-2.constants';
import { parseCertificate, readAlgorithmIdentifier } from './x509';
import type { Certificate } from '../types/signatures-x509.types';

function readAttributes(node: DerNode): CmsAttribute[] {
  const out: CmsAttribute[] = [];
  for (const attr of node.children) {
    expectUniversal(attr, Tag.Sequence, 'an Attribute');
    const oid = readOid(child(attr, 0, 'attribute type'));
    const values = expectUniversal(child(attr, 1, 'attribute values'), Tag.Set, 'attribute values');
    out.push({ oid, values: values.children });
  }
  return out;
}

/** The first certificate id of an ESS signing-certificate attribute (the signer's own). */
function readSigningCertificate(attributes: readonly CmsAttribute[]): EssCertificateId | undefined {
  const v2 = attributes.find(a => a.oid === OID.signingCertificateV2);
  const attribute = v2 ?? attributes.find(a => a.oid === OID.signingCertificate);
  const id = attribute?.values[0]?.children[0]?.children[0];
  if (!id) return undefined;
  try {
    const first = id.children[0];
    if (isUniversal(first, Tag.OctetString))
      return { hashOid: v2 ? OID.sha256 : OID.sha1, certificateHash: readOctetString(first) };
    if (!v2 || !isUniversal(first, Tag.Sequence)) return undefined;
    return {
      hashOid: readOid(child(first, 0, 'ESS hash algorithm')),
      certificateHash: readOctetString(child(id, 1, 'ESS certificate hash')),
    };
  } catch (error) {
    if (error instanceof Asn1Error) return undefined;
    throw error;
  }
}

function readSignerInfo(node: DerNode): SignerInfo {
  expectUniversal(node, Tag.Sequence, 'a SignerInfo');
  const items = node.children;
  let i = 0;
  const version = readSmallInteger(child(node, i++, 'SignerInfo version'));
  const sidNode = child(node, i++, 'signer identifier');
  let sid: SignerIdentifier;
  if (isUniversal(sidNode, Tag.Sequence)) {
    sid = {
      issuerDer: encoding(child(sidNode, 0, 'issuer')),
      serialBytes: readUnsignedIntegerBytes(child(sidNode, 1, 'serial number')),
    };
  } else if (isContext(sidNode, 0)) {
    sid = {
      subjectKeyIdentifier: sidNode.constructed
        ? readOctetString(child(sidNode, 0, 'key id'))
        : content(sidNode),
    };
  } else {
    throw new CmsFormatError('Unknown signer identifier');
  }
  const digestAlgorithm = readAlgorithmIdentifier(child(node, i++, 'digest algorithm'));
  let signedAttributes: CmsAttribute[] = [];
  let signedAttributesDer: Uint8Array | undefined;
  let berSignedAttributes = false;
  if (isContext(items[i], 0)) {
    const attrs = items[i++];
    signedAttributes = readAttributes(attrs);
    signedAttributesDer = encoding(attrs).slice();
    signedAttributesDer[0] = 0x31;
    berSignedAttributes = attrs.indefinite;
  }
  const signatureAlgorithm = readAlgorithmIdentifier(child(node, i++, 'signature algorithm'));
  const signature = readOctetString(child(node, i++, 'signature value'));
  const unsignedAttributes = isContext(items[i], 1) ? readAttributes(items[i]) : [];

  const first = (oid: string) => signedAttributes.find(a => a.oid === oid)?.values[0];
  const md = first(OID.messageDigest);
  const ct = first(OID.contentType);
  const st = first(OID.signingTime);
  const tst = unsignedAttributes.find(a => a.oid === OID.timeStampToken)?.values[0];
  return {
    version,
    sid,
    digestAlgorithm,
    signedAttributesDer,
    signedAttributes,
    unsignedAttributes,
    signatureAlgorithm,
    signature,
    messageDigest: md ? readOctetString(md) : undefined,
    contentType: ct ? readOid(ct) : undefined,
    signingTime: st ? readTime(st) : undefined,
    hasSigningCertificateAttribute: signedAttributes.some(
      a => a.oid === OID.signingCertificateV2 || a.oid === OID.signingCertificate
    ),
    signingCertificate: readSigningCertificate(signedAttributes),
    hasTimestampToken: !!tst,
    timestampToken: tst ? encoding(tst) : undefined,
    berSignedAttributes,
  };
}

function readTstInfo(bytes: Uint8Array): TstInfo {
  const node = parseDer(bytes);
  expectUniversal(node, Tag.Sequence, 'TSTInfo');
  const imprint = expectUniversal(child(node, 2, 'messageImprint'), Tag.Sequence, 'messageImprint');
  const genTimeNode = node.children[4];
  return {
    hashAlgorithm: readAlgorithmIdentifier(child(imprint, 0, 'imprint algorithm')),
    messageImprint: readOctetString(child(imprint, 1, 'imprint')),
    genTime: genTimeNode ? readTime(genTimeNode) : undefined,
  };
}

/**
 * Parses a DER/BER ContentInfo holding SignedData. Throws only {@link Asn1Error} or
 * {@link CmsFormatError}.
 */
export function parseSignedData(bytes: Uint8Array): SignedData {
  const info = parseDer(bytes);
  expectUniversal(info, Tag.Sequence, 'a ContentInfo');
  if (readOid(child(info, 0, 'content type')) !== OID.signedData)
    throw new CmsFormatError('The CMS content is not SignedData');
  const wrapper = child(info, 1, 'SignedData');
  if (!isContext(wrapper, 0)) throw new CmsFormatError('SignedData is not explicitly tagged');
  const sd = expectUniversal(child(wrapper, 0, 'SignedData'), Tag.Sequence, 'SignedData');
  const items = sd.children;
  let i = 0;
  const version = readSmallInteger(child(sd, i++, 'SignedData version'));
  const digestSet = expectUniversal(
    child(sd, i++, 'digest algorithms'),
    Tag.Set,
    'digest algorithms'
  );
  const digestAlgorithms = digestSet.children.map(readAlgorithmIdentifier);
  const encap = expectUniversal(
    child(sd, i++, 'encapsulated content'),
    Tag.Sequence,
    'EncapsulatedContentInfo'
  );
  const encapsulatedContentType = readOid(child(encap, 0, 'encapsulated content type'));
  let encapsulatedContent: Uint8Array | undefined;
  if (isContext(encap.children[1], 0))
    encapsulatedContent = readOctetString(child(encap.children[1], 0, 'encapsulated content'));

  const certificates: Certificate[] = [];
  let unreadableCertificates = 0;
  if (isContext(items[i], 0)) {
    const set = items[i++];
    for (const certNode of set.children) {
      if (certificates.length >= SIGNATURE_LIMITS.maxCertificates) {
        unreadableCertificates++;
        continue;
      }
      if (!isUniversal(certNode, Tag.Sequence)) continue; // attribute certificates and other choices
      try {
        certificates.push(parseCertificate(certNode));
      } catch (error) {
        if (!(error instanceof Asn1Error || error instanceof CmsFormatError)) throw error;
        unreadableCertificates++;
      }
    }
  }
  if (isContext(items[i], 1)) i++; // CRLs
  const signerSet = expectUniversal(child(sd, i, 'signer infos'), Tag.Set, 'SignerInfos');
  if (signerSet.children.length > SIGNATURE_LIMITS.maxSigners)
    throw new CmsFormatError('Too many SignerInfos');
  const signerInfos = signerSet.children.map(readSignerInfo);

  let tstInfo: TstInfo | undefined;
  if (encapsulatedContentType === OID.tstInfo && encapsulatedContent)
    tstInfo = readTstInfo(encapsulatedContent);

  let trailingGarbage = false;
  const end = info.offset + info.headerLength + info.length + (info.indefinite ? 2 : 0);
  for (let k = end; k < bytes.length; k++) {
    if (bytes[k] !== 0) {
      trailingGarbage = true;
      break;
    }
  }
  return {
    version,
    digestAlgorithms,
    encapsulatedContentType,
    encapsulatedContent,
    certificates,
    unreadableCertificates,
    signerInfos,
    tstInfo,
    trailingGarbage,
  };
}

/** The certificate a SignerInfo names, if the CMS carries it. */
export function findSignerCertificate(
  signedData: SignedData,
  signer: SignerInfo
): Certificate | undefined {
  const { sid } = signer;
  return signedData.certificates.find(cert => {
    if (sid.subjectKeyIdentifier)
      return (
        !!cert.subjectKeyIdentifier &&
        sameBytes(cert.subjectKeyIdentifier, sid.subjectKeyIdentifier)
      );
    return (
      !!sid.issuerDer &&
      !!sid.serialBytes &&
      sameBytes(cert.issuerDer, sid.issuerDer) &&
      sameBytes(cert.serialBytes, sid.serialBytes)
    );
  });
}

/** Parses the timestamp token carried as an unsigned attribute, or undefined when unreadable. */
export function parseTimestampToken(token: Uint8Array): SignedData | undefined {
  try {
    const node = parseDer(token);
    return parseSignedData(encoding(node));
  } catch (error) {
    if (error instanceof Asn1Error || error instanceof CmsFormatError) return undefined;
    throw error;
  }
}

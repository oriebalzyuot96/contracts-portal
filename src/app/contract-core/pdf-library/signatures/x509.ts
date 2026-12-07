/** Reads the parts of an X.509 certificate a signature report needs. No trust decisions here. */
import {
  child,
  content,
  encoding,
  expectUniversal,
  isContext,
  isUniversal,
  parseDer,
  parseInner,
  readBitString,
  readBoolean,
  readOctetString,
  readOid,
  readString,
  readTime,
  readUnsignedIntegerBytes,
  sameBytes,
  Tag,
  toHex,
} from './der';
import type { DerNode } from '../types/signatures-der.types';
import { KeyUsage } from '../enums/signatures-key-usage.enum';
import { NamedCurve } from '../enums/signatures-named-curve.enum';
import { Asn1Error, CmsFormatError } from './errors';
import { DN_NAMES, EXTENDED_KEY_USAGES, OID } from '../constants/signatures-2.constants';
import type {
  AlgorithmIdentifier,
  Certificate,
  CertificateSummary,
  DistinguishedNameAttribute,
} from '../types/signatures-x509.types';

const KEY_USAGE_BITS: KeyUsage[] = [
  KeyUsage.DigitalSignature,
  KeyUsage.NonRepudiation,
  KeyUsage.KeyEncipherment,
  KeyUsage.DataEncipherment,
  KeyUsage.KeyAgreement,
  KeyUsage.KeyCertSign,
  KeyUsage.CrlSign,
  KeyUsage.EncipherOnly,
  KeyUsage.DecipherOnly,
];

export function readAlgorithmIdentifier(node: DerNode): AlgorithmIdentifier {
  expectUniversal(node, Tag.Sequence, 'an AlgorithmIdentifier');
  const oid = readOid(child(node, 0, 'algorithm OID'));
  const params = node.children[1];
  return params && !isUniversal(params, Tag.Null) ? { oid, parameters: params } : { oid };
}

/** Bits of the modulus of an RSA SubjectPublicKeyInfo, or undefined when it cannot be read. */
function rsaModulusBits(spki: DerNode): number | undefined {
  try {
    const key = parseDer(readBitString(child(spki, 1, 'subjectPublicKey')).bytes);
    const modulus = readUnsignedIntegerBytes(child(key, 0, 'modulus'));
    return (modulus.length - 1) * 8 + (32 - Math.clz32(modulus[0]));
  } catch (error) {
    if (error instanceof Asn1Error) return undefined;
    throw error;
  }
}

export function readName(node: DerNode): DistinguishedNameAttribute[] {
  expectUniversal(node, Tag.Sequence, 'a Name');
  const out: DistinguishedNameAttribute[] = [];
  for (const rdn of node.children) {
    expectUniversal(rdn, Tag.Set, 'a RelativeDistinguishedName');
    for (const atv of rdn.children) {
      expectUniversal(atv, Tag.Sequence, 'an AttributeTypeAndValue');
      const oid = readOid(child(atv, 0, 'attribute type'));
      const valueNode = child(atv, 1, 'attribute value');
      const value =
        valueNode.constructed && !isUniversal(valueNode, Tag.Utf8String)
          ? `#${toHex(encoding(valueNode))}`
          : readString(valueNode);
      out.push({ oid, name: DN_NAMES[oid] ?? oid, value });
    }
  }
  return out;
}

export function formatName(attributes: readonly DistinguishedNameAttribute[]): string {
  return attributes.map(a => `${a.name}=${a.value.replace(/([,+"\\<>;])/g, '\\$1')}`).join(', ');
}

/** Parses a Certificate element. Throws {@link Asn1Error} or {@link CmsFormatError}. */
export function parseCertificate(node: DerNode): Certificate {
  if (!isUniversal(node, Tag.Sequence) || node.children.length < 3)
    throw new CmsFormatError('Not an X.509 certificate');
  const tbsNode = expectUniversal(node.children[0], Tag.Sequence, 'a TBSCertificate');
  const signatureAlgorithm = readAlgorithmIdentifier(node.children[1]);
  const signatureValue = readBitString(node.children[2]).bytes;

  let i = 0;
  let version = 1;
  const items = tbsNode.children;
  if (isContext(items[0], 0)) {
    const v = child(items[0], 0, 'version');
    version = (content(v)[0] ?? 0) + 1;
    i++;
  }
  const serialNode = items[i++];
  if (!serialNode) throw new CmsFormatError('Certificate has no serial number');
  const serialBytes = readUnsignedIntegerBytes(serialNode);
  i++; // inner signature algorithm, repeated outside
  const issuerNode = items[i++];
  const validity = items[i++];
  const subjectNode = items[i++];
  const spkiNode = items[i++];
  if (!issuerNode || !validity || !subjectNode || !spkiNode)
    throw new CmsFormatError('Truncated TBSCertificate');
  expectUniversal(validity, Tag.Sequence, 'Validity');
  expectUniversal(spkiNode, Tag.Sequence, 'SubjectPublicKeyInfo');
  const publicKeyAlgorithm = readAlgorithmIdentifier(child(spkiNode, 0, 'public key algorithm'));
  const isRsa =
    publicKeyAlgorithm.oid === OID.rsaEncryption || publicKeyAlgorithm.oid === OID.rsassaPss;
  const namedCurve =
    publicKeyAlgorithm.oid === OID.ecPublicKey &&
    publicKeyAlgorithm.parameters &&
    isUniversal(publicKeyAlgorithm.parameters, Tag.Oid)
      ? readOid(publicKeyAlgorithm.parameters)
      : undefined;

  const issuerAttributes = readName(issuerNode);
  const subjectAttributes = readName(subjectNode);
  let keyUsage: KeyUsage[] | undefined;
  let extendedKeyUsage: string[] | undefined;
  let isCA = false;
  let subjectKeyIdentifier: Uint8Array | undefined;
  let authorityKeyIdentifier: Uint8Array | undefined;

  for (; i < items.length; i++) {
    if (!isContext(items[i], 3)) continue;
    const extensions = expectUniversal(
      child(items[i], 0, 'extensions'),
      Tag.Sequence,
      'Extensions'
    );
    for (const ext of extensions.children) {
      expectUniversal(ext, Tag.Sequence, 'an Extension');
      const oid = readOid(child(ext, 0, 'extension OID'));
      const valueNode = ext.children[ext.children.length - 1];
      if (!isUniversal(valueNode, Tag.OctetString)) continue;
      try {
        const inner = parseInner(valueNode);
        if (oid === OID.keyUsage) {
          const { bytes, unusedBits } = readBitString(inner);
          const usages: KeyUsage[] = [];
          const totalBits = bytes.length * 8 - unusedBits;
          for (let bit = 0; bit < KEY_USAGE_BITS.length && bit < totalBits; bit++) {
            if (bytes[bit >> 3] & (0x80 >> (bit & 7))) usages.push(KEY_USAGE_BITS[bit]);
          }
          keyUsage = usages;
        } else if (oid === OID.extKeyUsage) {
          extendedKeyUsage = inner.children.map(c => {
            const id = readOid(c);
            return EXTENDED_KEY_USAGES[id] ?? id;
          });
        } else if (oid === OID.basicConstraints) {
          isCA = isUniversal(inner.children[0], Tag.Boolean) && readBoolean(inner.children[0]);
        } else if (oid === OID.subjectKeyIdentifier) {
          subjectKeyIdentifier = readOctetString(inner);
        } else if (oid === OID.authorityKeyIdentifier) {
          const keyId = inner.children.find(c => isContext(c, 0));
          if (keyId) authorityKeyIdentifier = content(keyId);
        }
      } catch (error) {
        if (!(error instanceof Asn1Error)) throw error;
      }
    }
  }

  return {
    der: encoding(node),
    tbs: encoding(tbsNode),
    version,
    serialNumber: toHex(serialBytes),
    serialBytes,
    issuer: formatName(issuerAttributes),
    issuerAttributes,
    issuerDer: encoding(issuerNode),
    subject: formatName(subjectAttributes),
    subjectAttributes,
    subjectDer: encoding(subjectNode),
    notBefore: readTime(child(validity, 0, 'notBefore')),
    notAfter: readTime(child(validity, 1, 'notAfter')),
    spki: encoding(spkiNode),
    publicKeyAlgorithm,
    namedCurve,
    rsaModulusBits: isRsa ? rsaModulusBits(spkiNode) : undefined,
    keyUsage,
    extendedKeyUsage,
    isCA,
    subjectKeyIdentifier,
    authorityKeyIdentifier,
    signatureAlgorithm,
    signatureValue,
  };
}

/** Whether `issuer` is named as the issuer of `cert` (and its key id matches when both carry one). */
export function isIssuedBy(cert: Certificate, issuer: Certificate): boolean {
  if (!sameBytes(cert.issuerDer, issuer.subjectDer)) return false;
  if (cert.authorityKeyIdentifier && issuer.subjectKeyIdentifier)
    return sameBytes(cert.authorityKeyIdentifier, issuer.subjectKeyIdentifier);
  return true;
}

export function isSelfIssued(cert: Certificate): boolean {
  return sameBytes(cert.issuerDer, cert.subjectDer);
}

export function summarizeCertificate(cert: Certificate): CertificateSummary {
  const find = (name: string) => cert.subjectAttributes.find(a => a.name === name)?.value;
  const keyLabel =
    cert.publicKeyAlgorithm.oid === OID.ecPublicKey
      ? `EC ${cert.namedCurve === OID.p256 ? NamedCurve.P256 : cert.namedCurve === OID.p384 ? NamedCurve.P384 : cert.namedCurve === OID.p521 ? NamedCurve.P521 : (cert.namedCurve ?? 'unknown curve')}`
      : cert.publicKeyAlgorithm.oid === OID.rsaEncryption ||
          cert.publicKeyAlgorithm.oid === OID.rsassaPss
        ? 'RSA'
        : cert.publicKeyAlgorithm.oid;
  return {
    subject: cert.subject,
    issuer: cert.issuer,
    commonName: find('CN'),
    organization: find('O'),
    serialNumber: cert.serialNumber,
    notBefore: cert.notBefore,
    notAfter: cert.notAfter,
    keyUsage: cert.keyUsage,
    extendedKeyUsage: cert.extendedKeyUsage,
    isCA: cert.isCA,
    selfIssued: isSelfIssued(cert),
    publicKey: keyLabel,
  };
}

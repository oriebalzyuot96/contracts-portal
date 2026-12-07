/** Signature encodings (/SubFilter) this module reads or prepares. */
export enum SignatureSubFilter {
  CadesDetached = 'ETSI.CAdES.detached',
  Pkcs7Detached = 'adbe.pkcs7.detached',
  Pkcs7Sha1 = 'adbe.pkcs7.sha1',
  Rfc3161 = 'ETSI.RFC3161',
}

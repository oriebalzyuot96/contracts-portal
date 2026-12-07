/**
 * The \x06DataSpaces storage of an encrypted package ([MS-OFFCRYPTO] 2.1 and 2.3.4.1): it names the
 * EncryptedPackage stream as data protected by the strong encryption transform.
 */
import { concat } from '../cfb/write';

const DS = '\u0006DataSpaces';
const TRANSFORM_ID = '{FF9A3F03-56EF-4613-BDD5-5A41C1D07246}';

function u32(...values: number[]): Uint8Array {
  const out = new Uint8Array(values.length * 4);
  const dv = new DataView(out.buffer);
  values.forEach((v, i) => dv.setUint32(i * 4, v, true));
  return out;
}

/** UNICODE-LP-P4: byte length, UTF-16 text, padded to four bytes. */
function lpp4(text: string): Uint8Array {
  const bytes = text.length * 2;
  const out = new Uint8Array(4 + Math.ceil(bytes / 4) * 4);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, bytes, true);
  for (let i = 0; i < text.length; i++) dv.setUint16(4 + i * 2, text.charCodeAt(i), true);
  return out;
}

/** Reader, updater and writer versions, all 1.0. */
const versions = () => u32(1, 1, 1);

export function dataSpaceStreams(): [string, Uint8Array][] {
  const version = concat([lpp4('Microsoft.Container.DataSpaces'), versions()]);
  const entryBody = concat([u32(1, 0), lpp4('EncryptedPackage'), lpp4('StrongEncryptionDataSpace')]);
  const map = concat([u32(8, 1), u32(entryBody.length + 4), entryBody]);
  const definition = concat([u32(8, 1), lpp4('StrongEncryptionTransform')]);
  const id = lpp4(TRANSFORM_ID);
  const header = concat([u32(8 + id.length, 1), id, lpp4('Microsoft.Container.EncryptionTransform'), versions()]);
  // EncryptionTransformInfo: an empty name, block size 0, cipher mode 0, reserved 4.
  const primary = concat([header, u32(0, 0, 0, 4)]);
  return [
    [`${DS}/Version`, version],
    [`${DS}/DataSpaceMap`, map],
    [`${DS}/DataSpaceInfo/StrongEncryptionDataSpace`, definition],
    [`${DS}/TransformInfo/StrongEncryptionTransform/\u0006Primary`, primary],
  ];
}

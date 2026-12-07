/** The /P entry of an encryption dictionary, to and from a list of {@link PdfPermission}. */
import { PdfPermission } from '../enums/protect-pdf-permission.enum';
import { ALL_PERMISSIONS } from '../constants/protect-2.constants';

const BIT: Readonly<Record<PdfPermission, number>> = {
  [PdfPermission.Print]: 1 << 2,
  [PdfPermission.Modify]: 1 << 3,
  [PdfPermission.Copy]: 1 << 4,
  [PdfPermission.Annotate]: 1 << 5,
  [PdfPermission.FillForms]: 1 << 8,
  [PdfPermission.Accessibility]: 1 << 9,
  [PdfPermission.Assemble]: 1 << 10,
  [PdfPermission.PrintHighQuality]: 1 << 11,
};

/** Bits 7, 8 and 13 to 32 are reserved and written as 1; bits 1 and 2 as 0. */
const RESERVED = 0xfffff0c0;
/** The signed 32-bit /P value granting these permissions (all of them when left out). */
export function permissionBits(permissions: readonly PdfPermission[] = ALL_PERMISSIONS): number {
  let bits = RESERVED;
  for (const permission of permissions) bits |= BIT[permission] ?? 0;
  return bits | 0;
}

/** The permissions a /P value grants. */
export function permissionsFromBits(bits: number): PdfPermission[] {
  return ALL_PERMISSIONS.filter(permission => (bits & BIT[permission]) !== 0);
}

/** /P as four bytes, low-order first, as the key derivations read it. */
export function permissionBytes(bits: number): Uint8Array {
  return Uint8Array.of(bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff, (bits >>> 24) & 0xff);
}

import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';

/** A recipient signs and initials at most once per page, and a document has one QR code. */
export const ONE_PER_PAGE: ReadonlySet<FieldType> = new Set([FieldType.Signature, FieldType.Initials]);

export const ONE_PER_DOCUMENT: ReadonlySet<FieldType> = new Set([FieldType.QrCode]);

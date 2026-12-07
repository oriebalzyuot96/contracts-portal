/** How an attachment relates to the document (/AFRelationship, PDF/A-3 and ISO 32000-2). */
export enum AfRelationship {
  Source = 'Source',
  Data = 'Data',
  Alternative = 'Alternative',
  Supplement = 'Supplement',
  EncryptedPayload = 'EncryptedPayload',
  FormData = 'FormData',
  Schema = 'Schema',
  Unspecified = 'Unspecified',
}

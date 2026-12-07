/** What had to be put right for a damaged PDF to open. */
export enum RepairKind {
  RebuiltIndex = 'rebuiltIndex',
  MissingHeader = 'missingHeader',
  JunkBeforeHeader = 'junkBeforeHeader',
  MisplacedObjects = 'misplacedObjects',
  StreamLengths = 'streamLengths',
  Truncated = 'truncated',
  Other = 'other',
}

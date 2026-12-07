/** Tabs of the fields panel; on phones each one opens as a bottom sheet. */
export enum FieldsTab {
  Palette = 'palette',
  Inspector = 'inspector',
  List = 'list',
}

/** Collapsible sections of the field settings. */
export enum InspectorSection {
  Content = 'content',
  Format = 'format',
  Behaviour = 'behaviour',
  Placement = 'placement',
}

/** Which pages "field location" places the selected fields on. */
export enum PageLocation {
  All = 'all',
  First = 'first',
  Last = 'last',
  Range = 'range',
}

/** How a signature, initials or stamp is made in the signature dialog. */
export enum SignatureTab {
  Type = 'type',
  Draw = 'draw',
  Upload = 'upload',
}

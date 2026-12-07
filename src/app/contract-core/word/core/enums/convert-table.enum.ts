export enum ConvertDirection {
  ToTable = 'toTable',
  ToText = 'toText',
}

export enum SeparatorChoice {
  Tab = 'tab',
  Comma = 'comma',
  Paragraph = 'paragraph',
  Other = 'other',
}

/** A conversion direction, as the enum or its plain value in a template attribute. */
export type ConvertDirectionRef = ConvertDirection | `${ConvertDirection}`;

/** What the skeleton stands in for. */
export enum SkeletonKind {
  Panel = 'panel',
  Thumbs = 'thumbs',
  Preview = 'preview',
  Chips = 'chips',
  Lines = 'lines',
}

/** A skeleton kind, as the enum or its plain value in a template attribute. */
export type SkeletonKindRef = SkeletonKind | `${SkeletonKind}`;

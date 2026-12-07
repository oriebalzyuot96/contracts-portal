/** Annotation flags (/F, ISO 32000-1 table 165). */
export enum AnnotationFlag {
  Invisible = 1,
  Hidden = 2,
  Print = 4,
  NoZoom = 8,
  NoRotate = 16,
  NoView = 32,
  ReadOnly = 64,
  Locked = 128,
  ToggleNoView = 256,
  LockedContents = 512,
}

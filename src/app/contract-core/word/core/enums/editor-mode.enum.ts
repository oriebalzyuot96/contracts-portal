/** The editor's working modes. Values match the engine's ViewMode so they pass straight through. */
export enum EditorMode {
  Edit = 'edit',
  Suggest = 'suggest',
  Approve = 'approve',
  Comment = 'comment',
  Sign = 'sign',
  Review = 'review',
  View = 'view',
}

/** Modes that change the text; suggest and approve record every change. */
export const EDITING_MODES: readonly EditorMode[] = [EditorMode.Edit, EditorMode.Suggest, EditorMode.Approve];
export const COMMENTING_MODES: readonly EditorMode[] = [...EDITING_MODES, EditorMode.Comment];
export const RESOLVING_MODES: readonly EditorMode[] = [EditorMode.Edit, EditorMode.Approve];
export const TRACKED_MODES: readonly EditorMode[] = [EditorMode.Suggest, EditorMode.Approve];
export const FIELD_MODES: readonly EditorMode[] = [EditorMode.Sign, EditorMode.Review];

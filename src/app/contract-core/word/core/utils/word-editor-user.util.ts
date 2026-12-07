import type { IUserData } from 'src/app/shared/types/models/user.interface';

/** Display name for comments, track changes and collaboration. */
export function wordEditorDisplayName(user: IUserData | null | undefined): string {
  if (!user) return '';
  return user.firstName?.trim() || user.userName?.trim() || user.email?.trim() || '';
}
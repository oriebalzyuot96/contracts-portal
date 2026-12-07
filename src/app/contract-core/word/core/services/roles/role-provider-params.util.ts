import { EditorMode } from '../../enums/editor-mode.enum';

const ALL_MODES: readonly EditorMode[] = Object.values(EditorMode);

function listParam(name: string): string[] {
  const value = new URLSearchParams(globalThis.location?.search ?? '').get(name);
  return value ? value.split(',').map((v) => v.trim()).filter(Boolean) : [];
}

export function listParamModes(): EditorMode[] {
  return listParam('modes').filter((m): m is EditorMode => ALL_MODES.includes(m as EditorMode));
}

export function listParamGroups(): string[] {
  return listParam('groups');
}

export function listParamUserName(): string {
  return new URLSearchParams(globalThis.location?.search ?? '').get('user')?.trim() ?? '';
}
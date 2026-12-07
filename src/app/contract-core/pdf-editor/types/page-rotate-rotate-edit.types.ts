import type { PageEdit } from './page-ops-page-edit.types';

export type RotateEdit = Extract<PageEdit, { kind: 'rotate' }>;

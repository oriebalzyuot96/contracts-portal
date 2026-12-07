import type { EditorSessionService } from '../../../../core/services/editor-session/editor-session.service';

export type Hit = ReturnType<NonNullable<EditorSessionService['editor']>['findAll']>[number];

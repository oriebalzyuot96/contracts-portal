import { inject, Injectable } from '@angular/core';
import { SecurityService } from 'src/app/core/auth/security.service';
import { EditorMode } from '../../enums/editor-mode.enum';
import { DocumentRef, RoleProvider } from '../../models/role-provider.models';
import { wordEditorDisplayName } from '../../utils/word-editor-user.util';
import { listParamGroups, listParamModes, listParamUserName } from './role-provider-params.util';

const ALL_MODES: readonly EditorMode[] = Object.values(EditorMode);

/**
 * Uses the signed-in Digital Contracts user for review identity.
 * Falls back to `?user=` in the address for local samples without auth.
 */
@Injectable()
export class LoggedInRoleProvider implements RoleProvider {
  private readonly security = inject(SecurityService, { optional: true });
  private readonly modes = listParamModes();
  private readonly groupList = listParamGroups();

  currentUser(): string {
    const logged = wordEditorDisplayName(this.security?.currentUser);
    if (logged) return logged;
    return listParamUserName();
  }

  groups(): readonly string[] {
    return this.groupList;
  }

  allowedModes(doc: DocumentRef): Promise<readonly EditorMode[]> {
    void doc;
    return Promise.resolve(this.modes.length ? this.modes : ALL_MODES);
  }
}
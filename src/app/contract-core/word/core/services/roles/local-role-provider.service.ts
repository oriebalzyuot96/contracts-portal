import { inject, Injectable } from '@angular/core';
import { EditorMode } from '../../enums/editor-mode.enum';
import { DocumentRef, RoleProvider } from '../../models/role-provider.models';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { listParamGroups, listParamModes } from './role-provider-params.util';

const ALL_MODES: readonly EditorMode[] = Object.values(EditorMode);

/**
 * Today's behaviour: the person picked in the top bar, no groups, every mode on every document.
 * `?modes=suggest,comment` and `?groups=editors` in the address narrow it locally, to try roles
 * without a server. This is a convenience, not security: a host app supplies the real roles.
 */
@Injectable()
export class LocalRoleProvider implements RoleProvider {
  private readonly session = inject(EditorSessionService);
  private readonly modes = listParamModes();
  private readonly groupList = listParamGroups();

  currentUser(): string {
    return this.session.author();
  }

  groups(): readonly string[] {
    return this.groupList;
  }

  allowedModes(doc: DocumentRef): Promise<readonly EditorMode[]> {
    void doc;
    return Promise.resolve(this.modes.length ? this.modes : ALL_MODES);
  }
}

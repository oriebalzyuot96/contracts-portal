import { InjectionToken } from '@angular/core';
import { RoleProvider } from '../../models/role-provider.models';

/**
 * Where the editor learns the current person, their groups and their allowed modes. The host app
 * provides it above the editor (a route or the app): `{ provide: ROLE_PROVIDER, useClass: ApiRoleProvider }`.
 * Without one, the editor falls back to its own LocalRoleProvider.
 */
export const ROLE_PROVIDER = new InjectionToken<RoleProvider>('WordEditorRoleProvider');

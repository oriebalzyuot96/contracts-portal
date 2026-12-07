import { inject, Injectable } from '@angular/core';
import { PortalStore } from '../data/portal-store.service';
import type { IUserData } from '../../shared/types/models/user.interface';

/** The signed-in portal user, in the shape the Word editor reads for comments and track changes. */
@Injectable({ providedIn: 'root' })
export class SecurityService {
  private readonly store = inject(PortalStore);

  get currentUser(): IUserData | null {
    const user = this.store.currentUser();
    if (!user) return null;
    const [firstName, ...rest] = user.name.split(' ');
    return { firstName, lastName: rest.join(' '), userName: user.name, email: user.email } as Partial<IUserData> as IUserData;
  }
}

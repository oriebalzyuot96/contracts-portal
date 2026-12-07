import { computed, inject, Injectable } from '@angular/core';
import { mentionSegments } from '../../utils/mentions.util';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { LocalRoleProvider } from '../roles/local-role-provider.service';
import { ROLE_PROVIDER } from '../roles/role-provider.token';

/**
 * People to @mention in comments, and notifying them. The list comes from the people picked in
 * this editor and the host's role provider; sending the notification needs the server, so until
 * it exists `isAvailable` is false and Notify says it is coming.
 */
@Injectable()
export class MentionsService {
  private readonly session = inject(EditorSessionService);
  private readonly roles = inject(ROLE_PROVIDER, { optional: true }) ?? inject(LocalRoleProvider);
  readonly isAvailable = false;

  readonly people = computed(
    () => {
    const me = this.session.author();
    const fromRoles = this.roles.currentUser();
    const authors = this.session.comments().map((c) => c.author);
    return [...new Set([...this.session.users(), fromRoles, me, ...authors].map((n) => n?.trim()).filter((n): n is string => !!n))];
    },
    { equal: (a, b) => a.length === b.length && a.every((n, i) => n === b[i]) }
  );

  /** The people a comment text mentions. */
  mentioned(text: string): string[] {
    return [...new Set(mentionSegments(text, this.people()).filter((s) => s.mention).map((s) => s.text.slice(1)))];
  }

  /** Asks the server to tell the mentioned people; until it can, a mention only stays in the comment text. */
  notify(text: string): boolean {
    if (!this.mentioned(text).length) return false;
    return this.isAvailable;
  }
}

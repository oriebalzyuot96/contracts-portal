import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TranslationKey } from '../../../core/i18n/translation-key';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import type { ObjectRef } from '../../../engine/editor';
import { StackMove } from '../../../engine/editor.enum';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { LayoutToolsService } from '../../../core/services/layout-tools/layout-tools.service';
import { SelectionObjectKind } from '../../../core/enums/selection-object-kind.enum';
import { IconNameRef } from '../../../shared/ui/icon/icon-name.enum';

const KIND_LABEL: Record<SelectionObjectKind, TranslationKey> = {
  picture: 'WORD_EDITOR_OBJECT_PICTURE',
  shape: 'WORD_EDITOR_OBJECT_SHAPE',
  textBox: 'WORD_EDITOR_OBJECT_TEXT_BOX',
  group: 'WORD_EDITOR_OBJECT_GROUP',
  other: 'WORD_EDITOR_OBJECT_OTHER',
};
const KIND_ICON: Record<SelectionObjectKind, IconNameRef> = {
  picture: 'image',
  shape: 'shape',
  textBox: 'text',
  group: 'group',
  other: 'layers',
};

const same = (a: ObjectRef | null, b: ObjectRef | null) =>
  !!a && !!b && a.pid === b.pid && a.index === b.index;

/**
 * Word's Selection Pane for the current page: the floating objects from the top of the stack down,
 * named by their wp:docPr name or their type. A click selects the object; the buttons move the
 * selected one up or down the stack. A double click or the pen renames an object, and the eye
 * hides it on the page or shows it again.
 */
@Component({
  selector: 'dc-wce-selection-pane',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Icon, IconButton, TextField, TranslatePipe],
  templateUrl: './selection-pane.component.html',
  styleUrl: './selection-pane.component.scss',
})
export class SelectionPane {
  readonly closed = output<void>();
  protected readonly session = inject(EditorSessionService);
  protected readonly Move = StackMove;
  private readonly commands = inject(EditorCommandsService);

  protected readonly selected = signal<ObjectRef | null>(this.session.view?.selectedObject ?? null);
  private readonly tick = signal(0);
  protected readonly items = computed(() => {
    this.tick();
    this.session.fieldTick();
    this.session.docTick();
    const view = this.session.view;
    return (view?.pageObjects(this.session.currentPage()) ?? []).map((o, k) => ({
      ...o,
      key: `${o.ref.pid}:${o.ref.index}`,
      label: o.name,
      kindLabel: KIND_LABEL[o.kind],
      icon: KIND_ICON[o.kind],
      n: k + 1,
    }));
  });
  protected readonly position = computed(() =>
    this.items().findIndex(o => same(o.ref, this.selected()))
  );
  protected readonly isSelected = (ref: ObjectRef) => same(ref, this.selected());

  protected pick(ref: ObjectRef): void {
    this.selected.set(ref);
    this.session.view?.selectObject(ref);
    this.session.syncFormat();
  }

  private readonly layout = inject(LayoutToolsService);
  /** The key of the object whose name is being typed. */
  protected readonly renaming = signal<string | null>(null);
  protected readonly anyHidden = computed(() => this.items().some(o => o.hidden));
  protected readonly allHidden = computed(() => this.items().every(o => o.hidden));

  protected rename(ref: ObjectRef, name: string): void {
    if (this.renaming() === null) return;
    this.renaming.set(null);
    if (this.layout.renameObject(ref, name)) this.tick.update(n => n + 1);
  }

  protected toggleHidden(ref: ObjectRef, hidden: boolean): void {
    if (this.layout.setObjectsHidden([ref], hidden)) this.tick.update(n => n + 1);
  }

  protected hideAll(hidden: boolean): void {
    const refs = this.items().filter(o => o.hidden !== hidden).map(o => o.ref);
    if (this.layout.setObjectsHidden(refs, hidden)) this.tick.update(n => n + 1);
  }

  protected move(to: StackMove): void {
    const ref = this.selected();
    if (ref && this.commands.arrange(to, ref)) this.tick.update(n => n + 1);
  }
}

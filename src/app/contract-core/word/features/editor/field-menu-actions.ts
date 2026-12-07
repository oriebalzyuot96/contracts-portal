import { MenuAction, MenuPrefix } from '../../core/enums/menu-action.enum';
import { FieldType } from '../../engine/fields';
import { AlignMode, FieldStore } from '../../engine/field-store';
import { MenuState } from '../../shared/ui/context-menu/context-menu.types';
import { SoundService } from '../../core/services/sound/sound.service';
import { Cue } from '../../core/enums/cue.enum';

/** Runs a signature-field item from the context menu. False when the action belongs to someone else. */
export function runFieldMenuAction(s: FieldStore, action: string, m: MenuState, sound: SoundService): boolean {
  const arg = (prefix: MenuPrefix) => action.slice(prefix.length);
  if (action.startsWith(MenuPrefix.Add)) s.create(arg(MenuPrefix.Add) as FieldType, m.page, m.ptX, m.ptY);
  else if (action.startsWith(MenuPrefix.Assign)) s.update(s.selection, () => ({ signerId: arg(MenuPrefix.Assign) }));
  else if (action.startsWith(MenuPrefix.Align)) {
    s.align(arg(MenuPrefix.Align) as AlignMode);
    sound.play(Cue.Snap);
  }
  else if (action === MenuAction.Copy) s.copy();
  else if (action === MenuAction.Paste) s.paste(m.page, { x: m.ptX, y: m.ptY });
  else if (action === MenuAction.Duplicate) s.duplicate();
  else if (action === MenuAction.Delete) s.remove();
  else if (action === MenuAction.Lock) {
    const lock = !s.selected().every((f) => f.locked);
    s.update(s.selection, () => ({ locked: lock }));
  } else return false;
  return true;
}

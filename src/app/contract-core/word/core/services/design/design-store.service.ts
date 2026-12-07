import { inject, Injectable, signal } from '@angular/core';
import { StorageKey } from '../../enums/storage-key.enum';
import { THEME_SLOTS, readTheme, type ColorScheme, type FontScheme } from '../../../engine/doc-theme';
import { blankDocx } from '../../utils/blank-docx.util';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { StorageService } from '../storage/storage.service';
import { DESIGN_LIMITS } from './constants/design-store.constants';
import type { DesignDefaults, StoredSchemes } from './models/design-store.model';

const HEX = /^#[0-9a-f]{6}$/i;
const isName = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= DESIGN_LIMITS.nameLength;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function isColorScheme(v: unknown): v is ColorScheme {
  if (!isRecord(v) || !isName(v['name']) || !isRecord(v['colors'])) return false;
  const colors = v['colors'];
  return THEME_SLOTS.every(slot => typeof colors[slot] === 'string' && HEX.test(colors[slot] as string));
}

export function isFontScheme(v: unknown): v is FontScheme {
  return isRecord(v) && isName(v['name']) && (['majorLatin', 'minorLatin', 'majorCs', 'minorCs'] as const).every(k => isName(v[k]));
}

function isStoredSchemes(v: unknown): v is StoredSchemes {
  if (!isRecord(v) || !Array.isArray(v['colors']) || !Array.isArray(v['fonts'])) return false;
  const { colors, fonts } = v as { colors: unknown[]; fonts: unknown[] };
  return colors.length <= DESIGN_LIMITS.schemes && fonts.length <= DESIGN_LIMITS.schemes && colors.every(isColorScheme) && fonts.every(isFontScheme);
}

const isNumber = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

function isDefaults(v: unknown): v is DesignDefaults {
  if (!isRecord(v)) return false;
  const theme = v['theme'];
  const spacing = v['spacing'];
  if (theme !== null && !(isRecord(theme) && isName(theme['name']) && isColorScheme(theme['colors']) && isFontScheme(theme['fonts']))) return false;
  if (spacing !== null && !(isRecord(spacing) && isNumber(spacing['before'], 0, 31680) && isNumber(spacing['after'], 0, 31680) && isNumber(spacing['line'], 120, 2400)))
    return false;
  return v['styleSet'] === null || isName(v['styleSet']);
}

/** The look Design > Set as Default kept in this browser; null when there is none or it was tampered with. */
export function readDesignDefaults(storage: StorageService): DesignDefaults | null {
  return storage.readJson<DesignDefaults | null>(StorageKey.DesignDefaults, null, isDefaults);
}

/** A new blank package with `look`, or with the built-in look when it is null. */
export async function blankDocumentWith(look: DesignDefaults | null): Promise<Uint8Array> {
  const blank = await blankDocx();
  if (!look) return blank;
  const { withDesignLook } = await import('../../../engine/design-defaults');
  return withDesignLook(blank, look);
}

/**
 * What the Design tools keep in this browser: the colour and font schemes the user made, and the
 * theme, style set and paragraph spacing a new blank document starts with.
 */
@Injectable()
export class DesignStoreService {
  private readonly storage = inject(StorageService);
  private readonly session = inject(EditorSessionService);
  private readonly stored = this.storage.readJson<StoredSchemes>(StorageKey.DesignSchemes, { colors: [], fonts: [] }, isStoredSchemes);

  readonly colorSchemes = signal<readonly ColorScheme[]>(this.stored.colors);
  readonly fontSchemes = signal<readonly FontScheme[]>(this.stored.fonts);
  readonly defaults = signal<DesignDefaults | null>(readDesignDefaults(this.storage));

  /** Keeps a scheme under its name, replacing one of the same name; the oldest goes when the list is full. */
  saveColors(scheme: ColorScheme): void {
    this.colorSchemes.update(list => [...list.filter(s => s.name !== scheme.name), scheme].slice(-DESIGN_LIMITS.schemes));
    this.write();
  }

  saveFonts(scheme: FontScheme): void {
    this.fontSchemes.update(list => [...list.filter(s => s.name !== scheme.name), scheme].slice(-DESIGN_LIMITS.schemes));
    this.write();
  }

  removeColors(name: string): void {
    this.colorSchemes.update(list => list.filter(s => s.name !== name));
    this.write();
  }

  removeFonts(name: string): void {
    this.fontSchemes.update(list => list.filter(s => s.name !== name));
    this.write();
  }

  setDefaults(defaults: DesignDefaults | null): boolean {
    this.defaults.set(defaults);
    return this.storage.writeJson(StorageKey.DesignDefaults, defaults);
  }

  /** Design > Set as Default: the theme and paragraph spacing of the open document, and the style set applied last. */
  async captureDefaults(styleSet: string | null): Promise<boolean> {
    const ed = this.session.editor;
    if (!ed) return false;
    const { defaultSpacing } = await import('../../../engine/style-sets');
    const theme = ed.doc.themeDocument ? readTheme(ed.doc.themeDocument) : null;
    return this.setDefaults({ theme, styleSet, spacing: defaultSpacing(ed) });
  }

  /** A new blank package, with the look Set as Default kept, when there is one. */
  blankDocument(): Promise<Uint8Array> {
    return blankDocumentWith(this.defaults());
  }

  private write(): void {
    this.storage.writeJson<StoredSchemes>(StorageKey.DesignSchemes, { colors: [...this.colorSchemes()], fonts: [...this.fontSchemes()] });
  }
}

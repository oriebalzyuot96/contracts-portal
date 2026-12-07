import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  linkedSignal,
  NgZone,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { SignatureField } from '../../../engine/fields';
import { SignatureTab } from '../../../core/enums/fields-tab.enum';
import { StorageKey } from '../../../core/enums/storage-key.enum';
import { TranslationKey } from '../../../core/i18n/translation-key';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { isStringRecord, StorageService } from '../../../core/services/storage/storage.service';
import { scheduleFrame } from '../../../core/utils/schedule.util';
import { SIGNATURE_INKS } from '../../../shared/constants/field-ui.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { FileButton } from '../../../shared/ui/file-button/file-button.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Switch } from '../../../shared/ui/switch/switch.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { SignatureTabOption, Stroke } from './models/signature-dialog.model';
import { isPictureDataUrl } from '../../../engine/safe';
import { checkUpload, FileKind } from 'src/app/shared/utils/upload-check.util';

const MAX_UPLOAD = 1024 * 1024;
/** Picture types an upload may have; anything else is refused before it is decoded. */
const UPLOAD_TYPES = new Set(['image/png', 'image/jpeg', 'image/svg+xml']);
const SIGNATURE_UPLOAD_KINDS: Record<string, readonly FileKind[]> = {
  png: ['png'],
  jpg: ['jpeg'],
  jpeg: ['jpeg'],
  svg: ['svg'],
};
/** Longest side of a stored upload, in pixels. */
const MAX_IMAGE_SIDE = 900;
const LATIN_FONTS = ['--wce-font-sign-1', '--wce-font-sign-2', '--wce-font-sign-3'];
const ARABIC_FONTS = ['--wce-font-sign-ar-1', '--wce-font-sign-ar-2', '--wce-font-sign-ar-3'];
const ARABIC = /[؀-ۿ]/;
const TABS: Record<SignatureTab, SignatureTabOption> = {
  [SignatureTab.Type]: {
    id: SignatureTab.Type,
    label: 'WORD_EDITOR_TYPE',
    icon: 'text',
    testId: 'pad-type',
  },
  [SignatureTab.Draw]: {
    id: SignatureTab.Draw,
    label: 'WORD_EDITOR_DRAW',
    icon: 'pen',
    testId: 'pad-draw',
  },
  [SignatureTab.Upload]: {
    id: SignatureTab.Upload,
    label: 'WORD_EDITOR_UPLOAD',
    icon: 'upload',
    testId: 'pad-upload-tab',
  },
};

/**
 * Fills a signature, initials, stamp or image field: type it in a script font, draw it, or upload
 * a picture. It can be kept as the recipient's default and reused next time.
 */
@Component({
  selector: 'dc-wce-signature-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    ColorField,
    Dialog,
    FileButton,
    Icon,
    IconButton,
    Switch,
    TextField,
    TranslatePipe,
  ],
  templateUrl: './signature-dialog.component.html',
  styleUrl: './signature-dialog.component.scss',
})
export class SignatureDialog {
  private readonly storage = inject(StorageService);
  private readonly session = inject(EditorSessionService);
  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly field = input.required<SignatureField>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly inks = SIGNATURE_INKS;
  protected readonly Tab = SignatureTab;
  protected readonly tab = linkedSignal<SignatureField, SignatureTab>({
    source: this.field,
    computation: () => untracked(this.tabs)[0].id,
  });
  protected readonly ink = signal(SIGNATURE_INKS[0].color);
  protected readonly typed = linkedSignal<SignatureField, string>({
    source: this.field,
    computation: f =>
      untracked(() => {
        const name = this.session.viewRef()?.store.signer(f.signerId)?.name ?? '';
        return this.isInitials()
          ? name
              .split(/\s+/)
              .map(p => p[0] ?? '')
              .join('')
              .slice(0, 3)
          : name;
      }),
  });
  /** Stays on the chosen font while it fits the script, so switching between Arabic and Latin keeps it valid. */
  protected readonly typedFont = linkedSignal<readonly string[], string>({
    source: () => this.fonts(),
    computation: (fonts, previous) =>
      previous && fonts.includes(previous.value) ? previous.value : fonts[0],
  });
  protected readonly uploaded = signal<string | null>(null);
  protected readonly uploadError = signal<TranslationKey | null>(null);
  protected readonly strokes = signal<Stroke[]>([]);
  protected readonly undone = signal<Stroke[]>([]);
  protected readonly remember = signal(true);
  private readonly pad = viewChild<ElementRef<HTMLCanvasElement>>('pad');

  protected readonly tabs = computed(() => {
    const t = this.field().type;
    const ids =
      t === 'Image' || t === 'Stamp'
        ? [SignatureTab.Upload]
        : [SignatureTab.Type, SignatureTab.Draw, SignatureTab.Upload];
    return ids.map(id => TABS[id]);
  });
  protected readonly isInitials = computed(() => this.field().type === 'Initials');
  protected readonly title = computed<TranslationKey>(() => {
    const t = this.field().type;
    return t === 'Initials'
      ? 'WORD_EDITOR_FILL_INITIALS'
      : t === 'Stamp'
        ? 'WORD_EDITOR_ADD_STAMP'
        : t === 'Image'
          ? 'WORD_EDITOR_ADD_IMAGE'
          : 'WORD_EDITOR_FILL_SIGNATURE';
  });
  protected readonly defaultLabel = computed<TranslationKey>(() => {
    const t = this.field().type;
    return t === 'Initials'
      ? 'WORD_EDITOR_DEFAULT_INITIALS'
      : t === 'Stamp'
        ? 'WORD_EDITOR_DEFAULT_STAMP'
        : t === 'Image'
          ? 'WORD_EDITOR_DEFAULT_IMAGE'
          : 'WORD_EDITOR_DEFAULT_SIGNATURE';
  });
  protected readonly saved = computed(() => this.readSaved()[this.savedKey()] ?? null);
  /** Arabic scripts when the text is Arabic, Latin scripts otherwise. */
  protected readonly fonts = computed(() =>
    ARABIC.test(this.typed()) ? ARABIC_FONTS : LATIN_FONTS
  );
  /** How many fields this value fills: linked copies and force-applied fields of the same signer. */
  protected readonly sameCount = computed(() => {
    const f = this.field();
    const all = this.session.viewRef()?.store.fields ?? [];
    return all.filter(
      o =>
        o.id === f.id ||
        (f.groupId && o.groupId === f.groupId) ||
        (f.forceApply && o.forceApply && o.type === f.type && o.signerId === f.signerId)
    ).length;
  });
  protected readonly canApply = computed(() =>
    this.tab() === SignatureTab.Draw
      ? this.strokes().length > 0
      : this.tab() === SignatureTab.Type
        ? this.typed().trim().length > 0
        : !!this.uploaded()
  );

  constructor() {
    // The pad is sized at the screen's pixel density, so strokes stay sharp.
    effect(onCleanup => {
      const pad = this.pad()?.nativeElement;
      if (pad && this.tab() === SignatureTab.Draw)
        onCleanup(scheduleFrame(() => this.sizePad(pad)));
    });
  }

  private readSaved(): Record<string, string> {
    // Saved pictures come back from storage that other code could have written: only PNG/JPEG data URLs are used.
    const saved = this.storage.readJson(StorageKey.SavedSignatures, {}, isStringRecord);
    return Object.fromEntries(Object.entries(saved).filter(([, v]) => isPictureDataUrl(v)));
  }

  private savedKey(): string {
    return `${this.field().signerId}:${this.field().type}`;
  }

  protected font(token: string): string {
    return `var(${token})`;
  }

  protected inkLabel(color: string): TranslationKey {
    return this.inks.find(i => i.color === color)?.label ?? 'WORD_EDITOR_INK_COLOR';
  }

  protected customInk(): boolean {
    return !this.inks.some(i => i.color === this.ink());
  }

  protected useSaved(data: string) {
    this.finish(data);
  }

  protected undo() {
    const list = this.strokes();
    if (!list.length) return;
    this.undone.set([...this.undone(), list[list.length - 1]]);
    this.strokes.set(list.slice(0, -1));
    this.redraw();
  }

  protected redo() {
    const list = this.undone();
    if (!list.length) return;
    this.strokes.set([...this.strokes(), list[list.length - 1]]);
    this.undone.set(list.slice(0, -1));
    this.redraw();
  }

  protected clear() {
    this.strokes.set([]);
    this.undone.set([]);
    this.redraw();
  }

  /** Smooth strokes: width from speed and pressure, curves through midpoints. */
  protected down(e: PointerEvent) {
    const pad = e.currentTarget as HTMLCanvasElement;
    const rect = pad.getBoundingClientRect();
    pad.setPointerCapture(e.pointerId);
    const stroke: Stroke = { color: this.ink(), points: [] };
    let last = { x: e.clientX - rect.left, y: e.clientY - rect.top, t: e.timeStamp };
    let width = 2.4;
    stroke.points.push({ x: last.x, y: last.y, w: width });
    this.strokes.set([...this.strokes(), stroke]);
    this.undone.set([]);
    const move = (ev: PointerEvent) => {
      for (const p of ev.getCoalescedEvents?.() ?? [ev]) {
        const at = { x: p.clientX - rect.left, y: p.clientY - rect.top, t: p.timeStamp };
        const speed = Math.hypot(at.x - last.x, at.y - last.y) / Math.max(1, at.t - last.t);
        width =
          width * 0.7 +
          Math.max(1.1, Math.min(3.6, 3.4 - speed * 1.4)) * (0.6 + (p.pressure || 0.5) * 0.8) * 0.3;
        stroke.points.push({ x: at.x, y: at.y, w: width });
        last = at;
      }
      drawStroke(pad.getContext('2d')!, stroke, Math.max(1, stroke.points.length - 6));
    };
    const up = () =>
      this.zone.run(() => {
        pad.removeEventListener('pointermove', move);
        pad.removeEventListener('pointerup', up);
        pad.removeEventListener('pointercancel', up);
        this.strokes.set([...this.strokes()]);
      });
    this.zone.runOutsideAngular(() => {
      pad.addEventListener('pointermove', move);
      pad.addEventListener('pointerup', up);
      pad.addEventListener('pointercancel', up);
    });
  }

  protected async onFile(file: File) {
    this.uploadError.set(null);
    if (file.size > MAX_UPLOAD || !UPLOAD_TYPES.has(file.type)) {
      this.uploadError.set(
        file.size > MAX_UPLOAD ? 'WORD_EDITOR_UPLOAD_TOO_BIG' : 'WORD_EDITOR_UPLOAD_BAD_TYPE'
      );
      return;
    }
    const problem = await checkUpload(file, {
      types: SIGNATURE_UPLOAD_KINDS,
      maxBytes: MAX_UPLOAD,
    });
    if (problem) {
      this.uploadError.set(
        problem === 'tooLarge' ? 'WORD_EDITOR_UPLOAD_TOO_BIG' : 'WORD_EDITOR_UPLOAD_BAD_TYPE'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onerror = () => this.uploadError.set('WORD_EDITOR_UPLOAD_BAD_TYPE');
      img.onload = () => {
        const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
        this.uploaded.set(canvas.toDataURL('image/png'));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  protected async apply() {
    let data: string | null = null;
    if (this.tab() === SignatureTab.Draw) {
      const pad = this.pad()?.nativeElement;
      data = pad ? trimCanvas(pad) : null;
    } else if (this.tab() === SignatureTab.Type) {
      const font =
        getComputedStyle(this.host.nativeElement).getPropertyValue(this.typedFont()).trim() ||
        'cursive';
      await document.fonts.load(`64px ${font}`).catch(() => []);
      data = renderTyped(this.typed(), this.ink(), font);
    } else data = this.uploaded();
    if (data) this.finish(data);
  }

  private finish(data: string) {
    // The value is still applied when the browser refuses storage.
    if (this.remember())
      this.storage.writeJson(StorageKey.SavedSignatures, {
        ...this.readSaved(),
        [this.savedKey()]: data,
      });
    this.done.emit(data);
  }

  private sizePad(pad: HTMLCanvasElement) {
    const dpr = window.devicePixelRatio || 1;
    const rect = pad.getBoundingClientRect();
    pad.width = Math.round(rect.width * dpr);
    pad.height = Math.round(rect.height * dpr);
    pad.getContext('2d')!.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.redraw();
  }

  private redraw() {
    const pad = this.pad()?.nativeElement;
    if (!pad) return;
    const ctx = pad.getContext('2d')!;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pad.width, pad.height);
    ctx.restore();
    for (const s of this.strokes()) drawStroke(ctx, s, 1);
  }
}

function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, from: number) {
  const pts = stroke.points;
  ctx.strokeStyle = ctx.fillStyle = stroke.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, pts[0].w / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  for (let i = Math.max(1, from); i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const prev = pts[i - 2] ?? a;
    ctx.lineWidth = b.w;
    ctx.beginPath();
    ctx.moveTo((prev.x + a.x) / 2, (prev.y + a.y) / 2);
    ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    ctx.stroke();
  }
}

/** Crops a canvas to its ink, with a little padding. */
function trimCanvas(canvas: HTMLCanvasElement): string | null {
  const ctx = canvas.getContext('2d')!;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }
  if (maxX < 0) return null;
  const pad = 8;
  const out = document.createElement('canvas');
  out.width = maxX - minX + pad * 2;
  out.height = maxY - minY + pad * 2;
  out
    .getContext('2d')!
    .drawImage(canvas, minX - pad, minY - pad, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

function renderTyped(text: string, ink: string, font: string): string {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const css = `96px ${font}`;
  ctx.font = css;
  const rtl = ARABIC.test(text);
  canvas.width = Math.ceil(ctx.measureText(text).width) + 48;
  canvas.height = 160;
  ctx.font = css;
  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = rtl ? 'right' : 'left';
  ctx.fillText(text, rtl ? canvas.width - 24 : 24, 84);
  return canvas.toDataURL('image/png');
}

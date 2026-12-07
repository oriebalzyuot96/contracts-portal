import type { PdfDocument } from '../document';
import type { PdfColor } from './graphics.types';
import type { PdfRef } from '../objects';
import type { WidgetStyle } from './form-builder-appearance.types';
import type { FormFonts } from '../form-builder/fonts';
import type { PageFrame } from './form-builder-geometry.types';
import type { TabStop } from './form-builder-tab-order.types';

/** What building one field needs from the build. */
export interface FieldBuildContext {
  readonly doc: PdfDocument;
  readonly fonts: FormFonts;
  readonly style: WidgetStyle;
  readonly textColor: PdfColor;
  frameOf(pageIndex: number): PageFrame;
}

/** A widget that was created and still has to be put on its page. */
export interface PlacedWidget extends TabStop {
  readonly ref: PdfRef;
  readonly pageIndex: number;
}

/** One field as created: its dictionary, widgets and whether its value was drawn. */
export interface CreatedField {
  readonly ref: PdfRef;
  readonly widgets: readonly PlacedWidget[];
  readonly drawn: boolean;
}

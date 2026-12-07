import { computed, inject, Injectable, signal } from '@angular/core';
import { APPEARANCE_FEATURES } from 'src/app/core/services/appearance/appearance-features';
import {
  AdvancedLookFeature,
  DEFAULT_ADVANCED_LOOK,
  WCE_BASIC_FEATURES,
  WordEditorFeatures,
} from '../../models/editor-features.models';

/** Which optional parts of the editor are on; set from the editor's `features` input. */
@Injectable()
export class EditorFeaturesService {
  readonly value = signal<WordEditorFeatures>(WCE_BASIC_FEATURES);
  readonly header = computed(() => this.value().header);
  readonly modes = computed(() => this.value().modes);
  readonly users = computed(() => this.value().users);
  readonly protection = computed(() => this.value().protection);
  readonly signatures = computed(() => this.value().signatures);
  readonly placeholders = computed(() => this.value().placeholders);
  readonly importPdf = computed(() => this.value().importPdf);
  readonly ocr = computed(() => this.value().ocr);
  readonly review = computed(() => this.value().review);
  readonly versions = computed(() => this.value().versions);
  readonly download = computed(() => this.value().download);
  readonly exportPdf = computed(() => this.value().exportPdf !== false);
  readonly theme = computed(() => this.value().theme);
  readonly accentColours = computed(() => this.value().accentColours);
  readonly display = computed(() => this.value().display);
  private readonly soundAvailable = inject(APPEARANCE_FEATURES).sound;
  readonly sounds = computed(() => this.soundAvailable && this.value().sounds);
  readonly thumbnailsOpen = computed(() => this.value().thumbnailsOpen);
  readonly characterDialog = computed(() => this.value().characterDialog);
  readonly thumbnailStyles = computed(() => this.value().thumbnailStyles);
  readonly bookReader = computed(() => this.value().bookReader);
  readonly voiceHelp = computed(() => this.value().voiceHelp);
  readonly violetPalette = computed(() => this.value().violetPalette);
  readonly advancedLook = computed<AdvancedLookFeature>(() => {
    const v = this.value().advancedLook;
    if (v === false) return { ...DEFAULT_ADVANCED_LOOK, switch: false };
    return v === true ? DEFAULT_ADVANCED_LOOK : { ...DEFAULT_ADVANCED_LOOK, ...v };
  });

  set(features: Partial<WordEditorFeatures> | null | undefined): void {
    this.value.set({ ...WCE_BASIC_FEATURES, ...(features ?? {}) });
  }
}

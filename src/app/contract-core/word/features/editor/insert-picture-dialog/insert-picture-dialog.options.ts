import { PictureTab } from '../../../core/enums/picture-tab.enum';
import { TranslationKey } from '../../../core/i18n/translation-key';
import { WrapKind } from '../../../engine/objects';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { AspectPreset } from './enums/aspect-preset.enum';
import type { PictureTranslate } from './types/insert-picture-dialog.types';
import { BYTES_PER_KB, BYTES_PER_MB } from './constants/insert-picture-dialog.constants';

/** The dialog's four steps. */
export function pictureTabs(t: PictureTranslate): SegmentOption<PictureTab>[] {
  return [
    {
      value: PictureTab.Crop,
      label: t('WORD_EDITOR_PICTURE_TAB_CROP'),
      testId: 'insert-picture-tab-crop',
    },
    {
      value: PictureTab.Adjust,
      label: t('WORD_EDITOR_PICTURE_TAB_ADJUST'),
      testId: 'insert-picture-tab-adjust',
    },
    {
      value: PictureTab.Size,
      label: t('WORD_EDITOR_PICTURE_TAB_SIZE'),
      testId: 'insert-picture-tab-size',
    },
    {
      value: PictureTab.Details,
      label: t('WORD_EDITOR_PICTURE_TAB_DETAILS'),
      testId: 'insert-picture-tab-details',
    },
  ];
}

/** Crop shapes: free, the picture's own, then the common ratios named by their numbers. */
export function aspectOptions(t: PictureTranslate): SegmentOption<AspectPreset>[] {
  return [
    {
      value: AspectPreset.Free,
      label: t('WORD_EDITOR_PICTURE_ASPECT_FREE'),
      testId: 'insert-picture-aspect-free',
    },
    {
      value: AspectPreset.Original,
      label: t('WORD_EDITOR_PICTURE_ASPECT_ORIGINAL'),
      testId: 'insert-picture-aspect-original',
    },
    ...[AspectPreset.Square, AspectPreset.Landscape, AspectPreset.Wide, AspectPreset.Portrait].map(
      value => ({ value, label: value, lang: 'en', testId: `insert-picture-aspect-${value}` })
    ),
  ];
}

/** How the inserted picture sits in the text. */
export function pictureWrapOptions(t: PictureTranslate): SegmentOption<WrapKind>[] {
  return (
    [
      ['inline', 'WORD_EDITOR_WRAP_INLINE'],
      ['square', 'WORD_EDITOR_SQUARE'],
      ['topBottom', 'WORD_EDITOR_WRAP_TOP_BOTTOM'],
      ['behind', 'WORD_EDITOR_WRAP_BEHIND'],
      ['front', 'WORD_EDITOR_WRAP_FRONT'],
    ] as [WrapKind, TranslationKey][]
  ).map(([value, key]) => ({
    value,
    label: t(key),
    testId: `insert-picture-wrap-${value}`,
  }));
}

/** A file size as the dialog shows it: megabytes with one decimal, otherwise whole kilobytes (at least 1). */
export function byteSizeLabel(
  bytes: number,
  t: (key: TranslationKey, n: string | number) => string
): string {
  return bytes >= BYTES_PER_MB
    ? t('WORD_EDITOR_PICTURE_MB', (bytes / BYTES_PER_MB).toFixed(1))
    : t('WORD_EDITOR_PICTURE_KB', Math.max(1, Math.round(bytes / BYTES_PER_KB)));
}

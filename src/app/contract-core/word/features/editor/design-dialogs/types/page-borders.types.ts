import type { PageBorderLine, PageBorderSide } from '../../../../engine/page-borders';

export type BorderSetting = 'none' | 'box' | 'shadow' | 'custom';
export type BorderScope = 'document' | 'section' | 'first' | 'notFirst';
export type Sides = Partial<Record<PageBorderSide, PageBorderLine>>;

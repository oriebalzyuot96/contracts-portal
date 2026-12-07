export const RECIPIENT_OPACITY = 0.5;

export const FIELD_EDITOR_OPACITY = 0.7;

export enum DEFAULT_APPROVAL {
  bgColor = 'rgba(252, 252, 253,0.5)',
  color = '#9DA4AE',
}
export enum TagColor {
  COLOR_0 = '#4534E4', // Indigo - First recipient
  COLOR_1 = '#7F00FF', // Purple - Second recipient
  COLOR_2 = '#46859F', // Teal - Third recipient
  COLOR_3 = '#3024A0',
  COLOR_4 = '#7AA7FA',
  COLOR_5 = '#7A88CE',
  COLOR_6 = '#1695B1',
  COLOR_7 = '#B240E7',
  COLOR_8 = '#4F7ACE',
  COLOR_9 = '#6ED1F9', // Light blue - Prefill (was COLOR_1)
}

export enum TagBgColor {
  COLOR_0 = '#F8F7FE', // Background for Indigo
  COLOR_1 = '#E5CCFF', // Background for Purple
  COLOR_2 = '#E4EBEE', // Background for Teal
  COLOR_3 = '#D6D3EC',
  COLOR_4 = '#E4EDFE',
  COLOR_5 = '#E4E7F5',
  COLOR_6 = '#D0EAEF',
  COLOR_7 = '#F0D9FA',
  COLOR_8 = '#DAEDFB',
  COLOR_9 = '#E0F2F9', // Background for Light Blue (was COLOR_1)
}

export interface TagColorFullConfig {
  class: string;
  titleClass: string;
  color: TagColor;
  bgColor: TagBgColor;
}

export function getTagColorConfig(index: number): TagColorFullConfig {
  const normalizedIndex = index % 10;

  const classMap = [
    'tag-action-one',
    'tag-action-two',
    'tag-action-three',
    'tag-action-four',
    'tag-action-five',
    'tag-action-six',
    'tag-action-seven',
    'tag-action-eight',
    'tag-action-nine',
    'tag-action-ten',
  ];

  const titleClassMap = [
    'title-one',
    'title-two',
    'title-three',
    'title-four',
    'title-five',
    'title-six',
    'title-seven',
    'title-eight',
    'title-nine',
    'title-ten',
  ];

  const color = TagColor[`COLOR_${normalizedIndex}` as keyof typeof TagColor];
  const bgColor = TagBgColor[`COLOR_${normalizedIndex}` as keyof typeof TagBgColor];

  return {
    class: classMap[normalizedIndex],
    titleClass: titleClassMap[normalizedIndex],
    color,
    bgColor,
  };
}
export function getBgColorFromTagColor(tagColor: string | TagBgColor | null | undefined): TagColor {
  if (!tagColor) return TagColor.COLOR_0;
  const index = Object.values(TagBgColor).indexOf(tagColor.toUpperCase() as TagBgColor);
  return Object.values(TagColor)[index] ?? TagColor.COLOR_0;
}

export function getColorFromTagColor(tagColor: string | TagColor | null | undefined): TagBgColor {
  if (!tagColor) return TagBgColor.COLOR_0;
  const index = Object.values(TagColor).indexOf(tagColor.toUpperCase() as TagColor);
  return Object.values(TagBgColor)[index] ?? TagBgColor.COLOR_0;
}
export function rgbaToHex(rgba: string | null | undefined): string {
  if (!rgba) return '#000000';
  const match = rgba.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return '#000000';

  const r = (+match[1]).toString(16).padStart(2, '0');
  const g = (+match[2]).toString(16).padStart(2, '0');
  const b = (+match[3]).toString(16).padStart(2, '0');

  return `#${r}${g}${b}`;
}

export function convertColorToHex(color: string | null | undefined): string {
  if (!color) return '';

  const trimmedColor = color.trim();

  if (/^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})$/.test(trimmedColor)) {
    if (trimmedColor.length === 4) {
      return `#${trimmedColor[1]}${trimmedColor[1]}${trimmedColor[2]}${trimmedColor[2]}${trimmedColor[3]}${trimmedColor[3]}`.toUpperCase();
    } else if (trimmedColor.length === 7) {
      return trimmedColor.toUpperCase();
    } else if (trimmedColor.length === 9) {
      return trimmedColor.substring(0, 7).toUpperCase();
    }
    return trimmedColor.toUpperCase();
  }

  const rgbMatch = trimmedColor.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/i);
  if (rgbMatch) {
    const r = parseInt(rgbMatch[1], 10);
    const g = parseInt(rgbMatch[2], 10);
    const b = parseInt(rgbMatch[3], 10);
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
  }

  const hslMatch = trimmedColor.match(/^hsla?\((\d+),\s*(\d+)%,\s*(\d+)%(?:,\s*([\d.]+))?\)$/i);
  if (hslMatch) {
    const h = parseInt(hslMatch[1], 10) / 360;
    const s = parseInt(hslMatch[2], 10) / 100;
    const l = parseInt(hslMatch[3], 10) / 100;

    let r, g, b;
    if (s === 0) {
      r = g = b = l; // achromatic
    } else {
      const hue2rgb = (p: number, q: number, t: number) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
      };

      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1 / 3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1 / 3);
    }

    r = Math.round(r * 255);
    g = Math.round(g * 255);
    b = Math.round(b * 255);

    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
  }

  const cmykMatch = trimmedColor.match(
    /^cmyk\((\d+(?:\.\d+)?)%?,\s*(\d+(?:\.\d+)?)%?,\s*(\d+(?:\.\d+)?)%?,\s*(\d+(?:\.\d+)?)%?\)$/i
  );
  if (cmykMatch) {
    let c = parseFloat(cmykMatch[1]);
    let m = parseFloat(cmykMatch[2]);
    let y = parseFloat(cmykMatch[3]);
    let k = parseFloat(cmykMatch[4]);

    if (c > 1) c = c / 100;
    if (m > 1) m = m / 100;
    if (y > 1) y = y / 100;
    if (k > 1) k = k / 100;

    const r = Math.round(255 * (1 - c) * (1 - k));
    const g = Math.round(255 * (1 - m) * (1 - k));
    const b = Math.round(255 * (1 - y) * (1 - k));

    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
  }

  try {
    const tempDiv = document.createElement('div');
    tempDiv.style.color = trimmedColor;
    const computedColor = window.getComputedStyle(tempDiv).color;

    const computedRgbMatch = computedColor.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
    if (computedRgbMatch) {
      const r = parseInt(computedRgbMatch[1], 10);
      const g = parseInt(computedRgbMatch[2], 10);
      const b = parseInt(computedRgbMatch[3], 10);
      return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
    }
  } catch (e) {}

  return trimmedColor;
}

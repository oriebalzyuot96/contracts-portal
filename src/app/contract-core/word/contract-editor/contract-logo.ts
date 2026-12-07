/** A logo given as a URL, a data URL or bare base64 (as the branding API sends it), as an image source. */
export function logoSource(value: string | null | undefined): string | null {
  const v = (value ?? '').trim();
  if (!v) return null;
  if (/^(data:|https?:|blob:|\/)/i.test(v)) return v;
  return `data:image/png;base64,${v}`;
}

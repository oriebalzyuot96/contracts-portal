export function resolveBrowserAssetUrl(pathFromSrcAssets: string): string {
  const normalized = pathFromSrcAssets.replace(/^\/+/, '');
  return typeof document !== 'undefined'
    ? new URL(normalized, document.baseURI).toString()
    : `/${normalized}`;
}

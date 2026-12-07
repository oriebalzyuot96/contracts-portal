/** The small SVG files under this folder, in one file the build writes (scripts/build-icon-bundle.js). */
export const SVG_BUNDLE_FOLDER = '/assets/images/';
const SVG_BUNDLE = `${SVG_BUNDLE_FOLDER}svg.bundle.json`;

let request: Promise<Readonly<Record<string, string>> | null> | null = null;
let loaded: Readonly<Record<string, string>> | null | undefined;

/**
 * Loads the bundle once per page and shares it: the server answers each request slowly over
 * HTTP/1.1, so one request for every icon replaces one each. Null when it could not be read.
 */
export function loadSvgBundle(): Promise<Readonly<Record<string, string>> | null> {
  request ??= fetch(`${window.location.origin}${SVG_BUNDLE}`, { credentials: 'same-origin' })
    .then(response => (response.ok ? response.json() : null))
    .catch(() => null)
    .then(bundle => (loaded = bundle));
  return request;
}

/** The bundle once it has loaded; undefined while it loads, null when it failed. */
export function svgBundleIfLoaded(): Readonly<Record<string, string>> | null | undefined {
  return loaded;
}

/** For tests: forget the loaded bundle. */
export function resetSvgBundle(): void {
  request = null;
  loaded = undefined;
}

/** iPhone, iPod and iPad, including an iPad that presents itself as a Mac. Every browser there runs on WebKit. */
export function isAppleMobile(
  nav: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> = navigator
): boolean {
  return (
    /iPhone|iPad|iPod/.test(nav.userAgent) ||
    (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
  );
}

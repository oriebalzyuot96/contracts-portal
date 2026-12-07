/** Registers pdf.js page roots with an IntersectionObserver in slices so huge docs do not freeze. */
export function observePageElementsChunked(options: {
  readonly count: number;
  readonly chunkSize: number;
  readonly isStale: () => boolean;
  readonly pageElement: (page: number) => HTMLElement | null;
  readonly observe: (element: HTMLElement) => void;
}): void {
  let page = 0;
  const step = (): void => {
    if (options.isStale()) return;
    const end = Math.min(page + options.chunkSize, options.count);
    for (; page < end; page++) {
      const div = options.pageElement(page);
      if (div) options.observe(div);
    }
    if (page < options.count) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
type Box = Pick<DOMRect, 'x' | 'y' | 'width' | 'height'>;

function compareBoxes(rect1: Box, rect2: Box): number {
  if (rect1.width === 0 && rect1.height === 0) return 1;
  if (rect2.width === 0 && rect2.height === 0) return -1;
  const top1 = rect1.y;
  const bot1 = rect1.y + rect1.height;
  const mid1 = rect1.y + rect1.height / 2;
  const top2 = rect2.y;
  const bot2 = rect2.y + rect2.height;
  const mid2 = rect2.y + rect2.height / 2;
  if (mid1 <= top2 && mid2 >= bot1) return -1;
  if (mid2 <= top1 && mid1 >= bot2) return 1;
  return rect1.x + rect1.width / 2 - (rect2.x + rect2.width / 2);
}

function compareElements(e1: Element, e2: Element): number {
  return compareBoxes(e1.getBoundingClientRect(), e2.getBoundingClientRect());
}

function binarySearchFirstItem<T>(items: T[], condition: (item: T) => boolean): number {
  let minIndex = 0;
  let maxIndex = items.length - 1;
  if (maxIndex < 0 || !condition(items[maxIndex])) return items.length;
  if (condition(items[minIndex])) return minIndex;
  while (minIndex < maxIndex) {
    const currentIndex = (minIndex + maxIndex) >> 1;
    if (condition(items[currentIndex])) maxIndex = currentIndex;
    else minIndex = currentIndex + 1;
  }
  return minIndex;
}

/**
 * A drop-in for pdf.js's `TextAccessibilityManager` (pdfjs-dist 6.x), which links annotation
 * elements into the text layer's reading order for screen readers.
 *
 * pdf.js sorts a page's text spans by calling `getBoundingClientRect` on both elements of every
 * comparison, so a page with a few thousand spans costs tens of thousands of layout reads and holds
 * the main thread for seconds while the signer scrolls. This version measures each span once and
 * sorts on those boxes, which gives the same order. The rest mirrors pdf.js; keep it in step when
 * pdfjs-dist is upgraded, since the viewer calls these methods by name.
 *
 * Measuring forces the browser to lay out every span of a page the moment it is drawn, which on a
 * phone holds the main thread for each page that scrolls past. The order is only read to place an
 * annotation element, so the spans are measured the first time one is placed; a page with none is
 * never measured.
 */
export class FastTextAccessibilityManager {
  private enabled = false;
  private isSorted = false;
  private textChildren: HTMLElement[] | null = null;
  private readonly textNodes = new Map<string, number>();
  private readonly waitingElements = new Map<HTMLElement, boolean>();

  setTextMapping(textDivs: HTMLElement[]): void {
    this.textChildren = textDivs;
    this.isSorted = false;
  }

  /** The text spans in reading order, measured and sorted on first use. */
  private orderedChildren(): HTMLElement[] | null {
    const children = this.textChildren;
    if (!children || this.isSorted) return children;
    const measured = children.map(element => ({ element, box: element.getBoundingClientRect() }));
    measured.sort((a, b) => compareBoxes(a.box, b.box));
    this.textChildren = measured.map(entry => entry.element);
    this.isSorted = true;
    return this.textChildren;
  }

  enable(): void {
    if (this.enabled) throw new Error('TextAccessibilityManager is already enabled.');
    if (!this.textChildren) throw new Error('Text divs and strings have not been set.');
    this.enabled = true;

    if (this.textNodes.size > 0) {
      const textChildren = this.orderedChildren() ?? [];
      for (const [id, nodeIndex] of this.textNodes) {
        if (!document.getElementById(id)) {
          this.textNodes.delete(id);
          continue;
        }
        this.addIdToAriaOwns(id, textChildren[nodeIndex]);
      }
    }
    for (const [element, isRemovable] of this.waitingElements) {
      this.addPointerInTextLayer(element, isRemovable);
    }
    this.waitingElements.clear();
  }

  disable(): void {
    if (!this.enabled) return;
    this.waitingElements.clear();
    this.textChildren = null;
    this.isSorted = false;
    this.enabled = false;
  }

  removePointerInTextLayer(element: HTMLElement): void {
    if (!this.enabled) {
      this.waitingElements.delete(element);
      return;
    }
    const { id } = element;
    const nodeIndex = this.textNodes.get(id);
    if (nodeIndex === undefined) return;
    const children = this.orderedChildren();
    if (!children?.length) return;
    const node = children[nodeIndex];
    this.textNodes.delete(id);
    let owns = node.getAttribute('aria-owns');
    if (owns?.includes(id)) {
      owns = owns
        .split(' ')
        .filter(x => x !== id)
        .join(' ');
      if (owns) {
        node.setAttribute('aria-owns', owns);
      } else {
        node.removeAttribute('aria-owns');
        node.setAttribute('role', 'presentation');
      }
    }
  }

  addPointerInTextLayer(element: HTMLElement, isRemovable: boolean): string | null {
    const { id } = element;
    if (!id) return null;
    if (!this.enabled) {
      this.waitingElements.set(element, isRemovable);
      return null;
    }
    if (isRemovable) this.removePointerInTextLayer(element);
    if (!this.textChildren?.length) return null;
    const children = this.orderedChildren();
    if (!children?.length) return null;
    const box = element.getBoundingClientRect();
    const index = binarySearchFirstItem(
      children,
      node => compareBoxes(box, node.getBoundingClientRect()) < 0
    );
    const nodeIndex = Math.max(0, index - 1);
    const child = children[nodeIndex];
    this.addIdToAriaOwns(id, child);
    this.textNodes.set(id, nodeIndex);
    const parent = child.parentNode as HTMLElement | null;
    return parent?.classList.contains('markedContent') ? parent.id : null;
  }

  moveElementInDOM(
    container: HTMLElement,
    element: HTMLElement,
    contentElement: HTMLElement,
    isRemovable: boolean
  ): string | null {
    const id = this.addPointerInTextLayer(contentElement, isRemovable);
    if (!container.hasChildNodes()) {
      container.append(element);
      return id;
    }
    const children = Array.from(container.childNodes).filter(
      (node): node is Element => node !== element && node instanceof Element
    );
    if (children.length === 0) return id;
    const index = binarySearchFirstItem(children, node => compareElements(element, node) < 0);
    if (index === 0) children[0].before(element);
    else children[index - 1].after(element);
    return id;
  }

  private addIdToAriaOwns(id: string, node: HTMLElement): void {
    const owns = node.getAttribute('aria-owns');
    if (!owns?.includes(id)) node.setAttribute('aria-owns', owns ? `${owns} ${id}` : id);
    node.removeAttribute('role');
  }
}

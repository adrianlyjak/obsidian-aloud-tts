/** Kept clear at the top and bottom, where e.g. the status bar covers text */
const EDGE_MARGIN_PIXELS = 64;

interface Span {
  top: number;
  bottom: number;
}

function isScroller(element: Element): boolean {
  if (element.scrollHeight <= element.clientHeight) {
    return false;
  }
  const overflow =
    element.ownerDocument.defaultView?.getComputedStyle(element).overflowY;
  return overflow === "auto" || overflow === "scroll";
}

/** The part of the screen where the scroller shows its content */
function visibleArea(scroller: Element): Span {
  const top = scroller.getBoundingClientRect().top + scroller.clientTop;
  return { top, bottom: top + scroller.clientHeight };
}

/** Returns how far the text has to move up to be comfortably visible */
function distanceToShow(text: Span, area: Span): number {
  const areaHeight = area.bottom - area.top;
  const margin = Math.min(EDGE_MARGIN_PIXELS, areaHeight / 4);
  // only the start of text taller than the screen can be shown
  const height = Math.min(text.bottom - text.top, areaHeight - 2 * margin);
  const isVisible =
    text.top >= area.top + margin && text.top + height <= area.bottom - margin;
  return isVisible ? 0 : text.top - (area.top + (areaHeight - height) / 2);
}

/**
 * Centers the range's text, unless it's already comfortably on screen. Unlike
 * `Element.scrollIntoView`, this follows a sentence inside a long paragraph.
 * Returns whether anything scrolled.
 */
export function scrollRangeIntoView(range: Range): boolean {
  let text: Span = range.getBoundingClientRect();
  if (text.bottom <= text.top) {
    return false; // hidden, e.g. in a collapsed callout
  }
  let scrolled = false;
  const start = range.startContainer;
  let element =
    start.nodeType === Node.ELEMENT_NODE
      ? (start as Element)
      : start.parentElement;
  for (; element; element = element.parentElement) {
    if (!isScroller(element)) {
      continue;
    }
    const area = visibleArea(element);
    const distance = distanceToShow(text, area);
    if (distance) {
      const before = element.scrollTop;
      element.scrollTo({ top: before + distance, behavior: "instant" });
      const moved = element.scrollTop - before;
      scrolled ||= moved !== 0;
      text = { top: text.top - moved, bottom: text.bottom - moved };
    }
    // an outer scroller can only show the part this one shows
    const top = Math.min(Math.max(text.top, area.top), area.bottom);
    text = { top, bottom: Math.max(top, Math.min(text.bottom, area.bottom)) };
  }
  return scrolled;
}

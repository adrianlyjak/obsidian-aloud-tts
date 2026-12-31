import { EditorView } from "@codemirror/view";

export interface ReadableBand {
  top: number;
  bottom: number;
}

export interface ChunkBounds {
  top: number;
  bottom: number;
}

const EDGE_MARGIN_PX = 8;
const MAX_TARGET_OFFSET_PX = 72;
const TARGET_TOP_RATIO = 0.16;
const SMOOTH_START_GUARD_MS = 500;
const SMOOTH_IDLE_GUARD_MS = 250;

const activeSmoothCleanups = new WeakMap<HTMLElement, () => void>();

/**
 * Pure scroll target calculation for autoscroll.
 *
 * Returns null when the active chunk already sits comfortably in the top half
 * of the readable viewport (no scroll needed). When the chunk is off screen or
 * in the bottom half, returns the clamped scrollTop that places the chunk near
 * the upper reading band without clipping tall chunks below the bottom edge.
 */
export function computeAutoScrollTop(
  band: ReadableBand,
  chunk: ChunkBounds,
  currentScrollTop: number,
  maxScrollTop: number,
): number | null {
  const height = band.bottom - band.top;
  if (height <= 0) {
    return null;
  }
  const midpoint = band.top + height / 2;
  const inTopHalf =
    chunk.top >= band.top + EDGE_MARGIN_PX &&
    chunk.top <= midpoint &&
    chunk.bottom <= band.bottom - EDGE_MARGIN_PX;

  if (inTopHalf) {
    return null;
  }

  const chunkHeight = Math.max(0, chunk.bottom - chunk.top);
  const preferredOffset = Math.min(
    MAX_TARGET_OFFSET_PX,
    height * TARGET_TOP_RATIO,
  );
  const maxOffsetForFit = height - chunkHeight - EDGE_MARGIN_PX;
  const targetOffset = Math.max(
    EDGE_MARGIN_PX,
    Math.min(preferredOffset, maxOffsetForFit),
  );
  const targetY = band.top + targetOffset;
  const rawTarget = currentScrollTop + (chunk.top - targetY);
  const clamped = Math.max(0, Math.min(Math.max(0, maxScrollTop), rawTarget));

  if (Math.abs(clamped - currentScrollTop) < 2) {
    return null;
  }
  return clamped;
}

function getReadableBand(cm: EditorView): ReadableBand | null {
  const scrollRect = cm.scrollDOM.getBoundingClientRect();
  if (scrollRect.height <= 0) {
    return null;
  }
  const viewEl =
    cm.dom.closest<HTMLElement>(".workspace-leaf-content") ?? cm.dom;
  const headerRect = viewEl
    .querySelector(".view-header")
    ?.getBoundingClientRect();
  const top = Math.max(
    scrollRect.top,
    headerRect && headerRect.height > 0 ? headerRect.bottom : scrollRect.top,
  );

  const navbarRect = cm.dom.ownerDocument
    .querySelector(".mobile-navbar")
    ?.getBoundingClientRect();
  const bottom =
    navbarRect &&
    navbarRect.height > 0 &&
    navbarRect.top > top &&
    navbarRect.top < scrollRect.bottom
      ? navbarRect.top
      : scrollRect.bottom;

  return bottom > top ? { top, bottom } : null;
}

function getChunkBounds(cm: EditorView, from: number, to: number): ChunkBounds {
  const docLen = cm.state.doc.length;
  const clampedFrom = Math.max(0, Math.min(docLen, from));
  const clampedEnd = Math.max(
    clampedFrom,
    Math.min(docLen, Math.max(from, to - 1)),
  );

  const startCoords = cm.coordsAtPos(clampedFrom);
  const endCoords = cm.coordsAtPos(clampedEnd);
  if (startCoords && endCoords) {
    return {
      top: Math.min(startCoords.top, endCoords.top),
      bottom: Math.max(startCoords.bottom, endCoords.bottom),
    };
  }

  const startBlock = cm.lineBlockAt(clampedFrom);
  const endBlock = cm.lineBlockAt(clampedEnd);
  return {
    top: cm.documentTop + startBlock.top,
    bottom: cm.documentTop + endBlock.bottom,
  };
}

function startProgrammaticSmoothGuard(
  cm: EditorView,
  markProgrammaticScroll: () => void,
): void {
  const scrollDOM = cm.scrollDOM;
  const win = cm.dom.ownerDocument.defaultView ?? window;
  activeSmoothCleanups.get(scrollDOM)?.();

  let timerId: number | undefined;
  const resetTimer = (delayMs: number): void => {
    if (timerId !== undefined) {
      win.clearTimeout(timerId);
    }
    timerId = win.setTimeout(cleanup, delayMs);
  };

  const onScroll = (): void => {
    markProgrammaticScroll();
    resetTimer(SMOOTH_IDLE_GUARD_MS);
  };

  const cleanup = (): void => {
    if (timerId !== undefined) {
      win.clearTimeout(timerId);
      timerId = undefined;
    }
    scrollDOM.removeEventListener("scroll", onScroll);
    scrollDOM.removeEventListener("scrollend", cleanup);
    scrollDOM.removeEventListener("wheel", cleanup);
    scrollDOM.removeEventListener("touchstart", cleanup);
    scrollDOM.removeEventListener("pointerdown", cleanup);
    cm.dom.removeEventListener("keydown", cleanup);
    if (activeSmoothCleanups.get(scrollDOM) === cleanup) {
      activeSmoothCleanups.delete(scrollDOM);
    }
  };

  activeSmoothCleanups.set(scrollDOM, cleanup);
  scrollDOM.addEventListener("scroll", onScroll, { passive: true });
  scrollDOM.addEventListener("scrollend", cleanup, { once: true });
  scrollDOM.addEventListener("wheel", cleanup, { passive: true, once: true });
  scrollDOM.addEventListener("touchstart", cleanup, {
    passive: true,
    once: true,
  });
  scrollDOM.addEventListener("pointerdown", cleanup, {
    passive: true,
    once: true,
  });
  cm.dom.addEventListener("keydown", cleanup, { passive: true, once: true });
  resetTimer(SMOOTH_START_GUARD_MS);
}

/**
 * Smoothly scrolls `cm` only when the active chunk is off screen or in the
 * bottom half of the readable viewport. Keeps `markProgrammaticScroll` fresh
 * throughout the smooth scroll animation unless interrupted by user input.
 */
export function autoScrollChunkIntoView(
  cm: EditorView,
  from: number,
  to: number,
  markProgrammaticScroll: () => void,
): void {
  const band = getReadableBand(cm);
  if (!band) {
    return;
  }
  const chunk = getChunkBounds(cm, from, to);
  const maxScrollTop = cm.scrollDOM.scrollHeight - cm.scrollDOM.clientHeight;
  const targetTop = computeAutoScrollTop(
    band,
    chunk,
    cm.scrollDOM.scrollTop,
    maxScrollTop,
  );
  if (targetTop === null) {
    return;
  }

  const reducedMotion = Boolean(
    cm.dom.ownerDocument.defaultView?.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    )?.matches,
  );
  const behavior: ScrollBehavior = reducedMotion ? "auto" : "smooth";

  markProgrammaticScroll();
  if (behavior === "smooth") {
    startProgrammaticSmoothGuard(cm, markProgrammaticScroll);
  }
  cm.scrollDOM.scrollTo({ top: targetTop, behavior });
}

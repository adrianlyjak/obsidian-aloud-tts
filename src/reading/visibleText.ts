import { codeAndComments } from "./codeAndComments";

const TEXT_BLOCKS =
  "p, li, h1, h2, h3, h4, h5, h6, tr, dt, dd, pre, .callout-title";

/** Markdown that isn't shown as text: comments, math, embeds, link targets, block ids */
const UNRENDERED =
  /%%[\s\S]*?(?:%%|$(?![\s\S]))|\$\$[\s\S]*?\$\$|\$[^$\n]+\$|!\[\[[^\]\n]*\]\]|!\[[^\]\n]*\]\([^)\n]*\)|\[\[[^\]|\n]*\||\]\([^)\n]*\)|\^[A-Za-z0-9-]+$/gm;

/** Quote marks, list numbers and checkboxes, and callout types before a line's text */
const LINE_MARKERS =
  /^(?:\s|>|(?:[-*+]|\d+[.)])\s(?:\[[^\]]\]\s)?|\[![^\]]*\][+-]?)+/;

/** Lines that can't continue the paragraph above: blanks, items, headings, rows */
export const NEW_BLOCK = /^[\s>]*(?:$|[-*+]\s|\d+[.)]\s|#|\|)/;

const IMAGES =
  /!\[[^\]\n]*\]\([^)\n]*\)|!\[\[[^\]|#\n]*\.(?:png|jpe?g|gif|webp|avif|svg|bmp|mp[34]|webm|ogg|wav|m4a|mov|pdf)(?:[|#][^\]\n]*)?\]\]/gi;

/** Whether markdown has words to read, unlike a rule or an image on its own */
export function isSpeakable(source: string): boolean {
  return /[\p{L}\p{N}]/u.test(source.replace(IMAGES, ""));
}

/**
 * Where a view's readable area starts on screen. Phones draw the status bar and
 * the view header over the top of the note, and slide the header away while
 * scrolling.
 */
export function visibleTop(viewEl: HTMLElement, contentEl: Element): number {
  const header = viewEl.querySelector(".view-header");
  const statusBar = parseFloat(
    getComputedStyle(viewEl).getPropertyValue("--safe-area-inset-top"),
  );
  return Math.max(
    contentEl.getBoundingClientRect().top,
    header?.getBoundingClientRect().bottom ?? 0,
    statusBar || 0,
  );
}

/**
 * How far down the screen to look for a paragraph to start from. Past the top
 * third, the paragraph cut off at the top is the one being read.
 */
export function startLimit(top: number, contentEl: Element): number {
  return top + (contentEl.getBoundingClientRect().bottom - top) / 3;
}

/**
 * Offset in `source` of the first paragraph in `root` that begins between
 * `top` and `limit`, or null if none does. See `visibleTextOffset`.
 */
export function startingTextOffset(
  root: HTMLElement,
  top: number,
  limit: number,
  source: string,
): number | null {
  const texts = textNodes(root);
  const seen = new Set<Element>();
  for (const node of texts) {
    const block = embedOf(node, root) ?? blockOf(node, root);
    if (seen.has(block)) {
      continue;
    }
    seen.add(block);
    const rect = textRect(node);
    if (rect.height > 0 && rect.top >= top - 1) {
      return rect.top <= limit
        ? sourceOffsetOf(node, texts, root, source)
        : null;
    }
  }
  return null;
}

/**
 * Offset in `source` of the line that holds the first text in `root` at least
 * partly below `top`, or null if all of its text is above. A long callout or
 * list is a single element to Obsidian, so this looks inside it. `source` is
 * the markdown that `root` renders; text that can't be found in it counts as
 * its start.
 */
export function visibleTextOffset(
  root: HTMLElement,
  top: number,
  source: string,
): number | null {
  const texts = textNodes(root);
  const visible = texts.find((node) => {
    const rect = textRect(node);
    return rect.height > 0 && rect.bottom > top + 1;
  });
  return visible ? sourceOffsetOf(visible, texts, root, source) : null;
}

/** Offset in `source` of the paragraph or embed that shows `node` */
function sourceOffsetOf(
  node: Text,
  texts: Text[],
  root: HTMLElement,
  source: string,
): number {
  const embed = embedOf(node, root);
  if (embed) {
    const embeds = Array.from(root.querySelectorAll(".internal-embed")).filter(
      (el) => !el.parentElement?.closest(".internal-embed"),
    );
    const hidden = codeAndComments(source);
    const links = [...source.matchAll(/!\[\[/g)]
      .map(({ index }) => index ?? 0)
      .filter((at) => !hidden.some(({ from, to }) => from <= at && at < to));
    const link = links[embeds.indexOf(embed)];
    return link === undefined ? 0 : source.lastIndexOf("\n", link) + 1;
  }

  const blocks = new Map<Element, string>();
  for (const other of texts.filter((text) => !embedOf(text, root))) {
    const block = blockOf(other, root);
    blocks.set(block, (blocks.get(block) ?? "") + wordChars(other.data));
  }
  const wanted = blockOf(node, root);
  const text = blocks.get(wanted) ?? "";
  let copiesBefore = 0;
  for (const [block, blockText] of blocks) {
    if (block === wanted) {
      break;
    }
    copiesBefore += blockText === text ? 1 : 0;
  }
  const offset = lineOffsetOf(text, source, copiesBefore);
  return wanted.closest("pre") ? fenceAround(offset, source) : offset;
}

/** Offset of the mark that opens a code block, so its text still reads as code */
function fenceAround(offset: number, source: string): number {
  const fence = codeAndComments(source).find(
    ({ kind, from, to }) => kind === "fence" && from <= offset && offset < to,
  );
  return fence?.from ?? offset;
}

/**
 * Offset of the line where a paragraph reading `text` starts, skipping
 * `copiesBefore` identical ones. Failing that, the line that starts most like
 * it, since math and footnotes don't read the same once rendered.
 */
function lineOffsetOf(
  text: string,
  source: string,
  copiesBefore: number,
): number {
  // keep the line breaks, so that lines still match up with the source
  const lines = source
    .replace(UNRENDERED, (match) => match.replace(/[^\n]/g, ""))
    .split("\n")
    .map((line) => wordChars(line.replace(LINE_MARKERS, "")));
  const exact: number[] = [];
  let closest = 0;
  let closestLength = 0;
  let offset = 0;
  const sourceLines = source.split("\n");
  sourceLines.forEach((line, first) => {
    let joined = lines[first];
    let last = first;
    while (
      joined &&
      joined.length < text.length &&
      last + 1 < lines.length &&
      !NEW_BLOCK.test(sourceLines[last + 1])
    ) {
      joined += lines[++last];
    }
    if (joined && joined === text) {
      exact.push(offset);
    }
    const shared = sharedStart(joined, text);
    if (shared > closestLength) {
      closest = offset;
      closestLength = shared;
    }
    offset += line.length + 1;
  });
  return exact[Math.min(copiesBefore, exact.length - 1)] ?? closest;
}

function sharedStart(a: string, b: string): number {
  let length = 0;
  while (length < a.length && a[length] === b[length]) {
    length++;
  }
  return length;
}

/** Lowercased letters and digits only, so markdown syntax never blocks a match */
function wordChars(text: string): string {
  return text.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
}

function textNodes(root: HTMLElement): Text[] {
  const walker = root.ownerDocument.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
  );
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (wordChars(node.data)) {
      nodes.push(node);
    }
  }
  return nodes;
}

function textRect(node: Text): DOMRect {
  const range = node.ownerDocument.createRange();
  range.selectNodeContents(node);
  return range.getBoundingClientRect();
}

function blockOf(node: Text, root: HTMLElement): Element {
  const block = node.parentElement?.closest(TEXT_BLOCKS);
  return block && root.contains(block) ? block : root;
}

/** The outermost embed inside `root` that shows this text */
function embedOf(node: Text, root: HTMLElement): Element | null {
  let outermost: Element | null = null;
  let el = node.parentElement;
  while (el && el !== root) {
    if (el.classList.contains("internal-embed")) {
      outermost = el;
    }
    el = el.parentElement;
  }
  return outermost;
}

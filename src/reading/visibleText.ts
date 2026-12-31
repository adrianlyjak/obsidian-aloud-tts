const TEXT_BLOCKS =
  "p, li, h1, h2, h3, h4, h5, h6, tr, dt, dd, pre, .callout-title";

/** Markdown that isn't shown as text: comments, embeds, link targets, block ids */
const UNRENDERED =
  /%%[\s\S]*?(?:%%|$(?![\s\S]))|!\[\[[^\]\n]*\]\]|!\[[^\]\n]*\]\([^)\n]*\)|\[\[[^\]|\n]*\||\]\([^)\n]*\)|\^[A-Za-z0-9-]+$/gm;

/** Quote marks, list numbers and checkboxes, and callout types before a line's text */
const LINE_MARKERS =
  /^(?:\s|>|(?:[-*+]|\d+[.)])\s(?:\[[^\]]\]\s)?|\[![^\]]*\][+-]?)+/;

/** Lines that can't continue the paragraph above: blanks, items, headings, rows */
const NEW_BLOCK = /^[\s>]*(?:$|[-*+]\s|\d+[.)]\s|#|\|)/;

/**
 * Where a view's readable area starts on screen. Phones draw the view header
 * over the top of the note, and slide it away while scrolling.
 */
export function visibleTop(viewEl: HTMLElement, contentEl: Element): number {
  const content = contentEl.getBoundingClientRect();
  const headerBottom =
    viewEl.querySelector(".view-header")?.getBoundingClientRect().bottom ?? 0;
  // stacked tabs turn the header into a full-height strip beside the note
  const isAcrossTop = headerBottom < content.top + content.height / 2;
  return isAcrossTop ? Math.max(content.top, headerBottom) : content.top;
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
  const visible = texts.find((node) => isBelow(node, top));
  if (!visible) {
    return null;
  }
  const embed = embedOf(visible, root);
  if (embed) {
    const embeds = Array.from(root.querySelectorAll(".internal-embed")).filter(
      (el) => !el.parentElement?.closest(".internal-embed"),
    );
    const link = [...source.matchAll(/!\[\[/g)][embeds.indexOf(embed)];
    return link ? source.lastIndexOf("\n", link.index) + 1 : 0;
  }

  const blocks = new Map<Element, string>();
  for (const node of texts.filter((text) => !embedOf(text, root))) {
    const block = blockOf(node, root);
    blocks.set(block, (blocks.get(block) ?? "") + wordChars(node.data));
  }
  const wanted = blockOf(visible, root);
  const text = blocks.get(wanted) ?? "";
  let copiesBefore = 0;
  for (const [block, blockText] of blocks) {
    if (block === wanted) {
      break;
    }
    copiesBefore += blockText === text ? 1 : 0;
  }
  return lineOffsetOf(text, source, copiesBefore);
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

function isBelow(node: Text, top: number): boolean {
  const range = node.ownerDocument.createRange();
  range.selectNodeContents(node);
  const rect = range.getBoundingClientRect();
  return rect.height > 0 && rect.bottom > top + 1;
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

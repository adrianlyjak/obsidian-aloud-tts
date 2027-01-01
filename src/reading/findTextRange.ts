/**
 * Rendered parts of a note that aren't its text: embed titles and links, the
 * properties panel, and buttons such as copy-code or fold toggles.
 */
const NOT_NOTE_TEXT =
  ".embed-title, .markdown-embed-link, .metadata-container, .frontmatter-container, button, .copy-code-button, .collapse-indicator";

/** A character of rendered text and where it sits in the DOM */
interface CharPosition {
  node: Text;
  offset: number;
}

/**
 * Marks the spoken text keeps but rendered text doesn't have: a list item's
 * bullet, number, or checkbox, and a callout's type.
 */
const LINE_MARKS =
  /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+(?:\[.\][ \t]+)?)?(?:\[![^\]\n]+\][-+]?)?/gm;

/**
 * The note text in the nodes that `within` touches, without whitespace, because
 * rendered HTML and the spoken text break lines differently (block elements
 * have no space between them).
 */
function indexText(within: Range): { text: string; positions: CharPosition[] } {
  const walker = within.startContainer.ownerDocument!.createTreeWalker(
    within.commonAncestorContainer,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: (node) =>
        !within.intersectsNode(node) ||
        node.parentElement?.closest(NOT_NOTE_TEXT)
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    },
  );
  let text = "";
  const positions: CharPosition[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = (node as Text).data;
    for (let offset = 0; offset < value.length; offset++) {
      if (!/\s/.test(value[offset])) {
        text += value[offset];
        positions.push({ node: node as Text, offset });
      }
    }
  }
  return { text, positions };
}

/**
 * Finds where `spoken` appears in the rendered text of `within`, ignoring
 * whitespace and, if needed, marks that start a line. Prefers a copy that
 * starts after the range `after`, e.g. the previous sentence. Returns null when
 * it can't be found.
 */
export function findTextRange(
  within: Range,
  spoken: string,
  after?: Range,
): Range | null {
  const { text, positions } = indexText(within);
  const next = after
    ? positions.findIndex(
        ({ node, offset }) => after.comparePoint(node, offset) > 0,
      )
    : 0;
  for (const candidate of [spoken, spoken.replace(LINE_MARKS, "")]) {
    const needle = candidate.replace(/\s+/g, "");
    if (!needle) {
      continue;
    }
    const later = next < 0 ? -1 : text.indexOf(needle, next);
    const index = later < 0 ? text.indexOf(needle) : later;
    if (index >= 0) {
      const first = positions[index];
      const last = positions[index + needle.length - 1];
      const range = first.node.ownerDocument.createRange();
      range.setStart(first.node, first.offset);
      range.setEnd(last.node, last.offset + 1);
      return range;
    }
  }
  return null;
}

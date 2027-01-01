/**
 * Letters and digits only, so markdown syntax never blocks a match, plus the
 * marks that change a number: 1.20 isn't 120, and -25 isn't 25.
 */
const COMPARED = /[\p{L}\p{N}]|[-+\u2212.,](?=\p{N})/gu;

/**
 * Source text that reading view never shows: the target of an aliased
 * [[target|alias]], a markdown link's (url), %% comments %%, and ^block-ids.
 */
const UNRENDERED_SOURCE =
  /\[\[[^\]|]*\||\]\([^)]*\)|%%[\s\S]*?(?:%%|(?![\s\S]))|\^[A-Za-z0-9-]+$/gm;

/** A link's opening (with any target before its text), text, and closing */
const LINK = /(\[\[(?:[^\][|\n]*\|)?|\[)([^\][\n]*)(\]\]|\]\([^)\n]*\))/g;

/**
 * The source from `start` to `end`. A link cut by either edge is no longer
 * recognized as one, so all but its text is blanked, or its target would be read.
 */
function readableSlice(source: string, start: number, end: number): string {
  const blank = (part: string) => " ".repeat(part.length);
  return source
    .replace(
      LINK,
      (link, open: string, text: string, close: string, from: number) => {
        const to = from + link.length;
        const isCut = (from < start && start < to) || (from < end && end < to);
        return isCut ? blank(open) + text + blank(close) : link;
      },
    )
    .slice(start, end);
}

/** The first copy of `text` from `from` on that reading view shows */
function indexOfShown(
  source: string,
  text: string,
  from: number,
  hidden: Set<number>,
): number {
  let index = source.indexOf(text, from);
  while (index >= 0 && hidden.has(index)) {
    index = source.indexOf(text, index + 1);
  }
  return index;
}

function hiddenOffsets(source: string): Set<number> {
  const hidden = new Set<number>();
  for (const match of source.matchAll(UNRENDERED_SOURCE)) {
    for (let i = 0; i < match[0].length; i++) {
      hidden.add(match.index! + i);
    }
  }
  return hidden;
}

/**
 * Finds the source span of text selected in rendered markdown, searching from
 * `from` (e.g. the start of the section holding the selection), and the text to
 * read there. Unless the source has the selection word for word, formatting
 * marks and link targets are ignored, since the rendered text has lost them.
 * Returns null when the text isn't found.
 */
export function locateInSource(
  source: string,
  rendered: string,
  from: number,
): { start: number; end: number; text: string } | null {
  const hidden = hiddenOffsets(source);
  const at = (start: number, end: number) => ({
    start,
    end,
    text: readableSlice(source, start, end),
  });
  const exact = rendered.trim();
  const exactIndex = exact ? indexOfShown(source, exact, from, hidden) : -1;
  if (exactIndex >= 0) {
    return at(exactIndex, exactIndex + exact.length);
  }
  const needle = (rendered.match(COMPARED) ?? [])
    .map((char) => char.toLowerCase())
    .join("");
  if (!needle) {
    return null;
  }
  let haystack = "";
  const offsets: number[] = [];
  for (const match of source.matchAll(COMPARED)) {
    const offset = match.index ?? 0;
    if (offset >= from && !hidden.has(offset)) {
      const char = match[0].toLowerCase();
      haystack += char;
      for (let i = 0; i < char.length; i++) {
        offsets.push(offset + Math.min(i, match[0].length - 1));
      }
    }
  }
  const index = haystack.indexOf(needle);
  if (index < 0) {
    return null;
  }
  return at(offsets[index], offsets[index + needle.length - 1] + 1);
}

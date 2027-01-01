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

const LINK = /\[\[[^\][\n]*\]\]|\[[^\][\n]*\]\([^)\n]*\)/g;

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
 * `from` (e.g. the start of the section holding the selection). Formatting
 * marks and link targets are ignored, since the rendered text has lost them. A
 * link that an edge of the selection cuts is included whole. Returns null when
 * the text isn't found.
 */
export function locateInSource(
  source: string,
  rendered: string,
  from: number,
): { start: number; end: number } | null {
  const needle = (rendered.match(COMPARED) ?? [])
    .map((char) => char.toLowerCase())
    .join("");
  if (!needle) {
    return null;
  }
  const hidden = hiddenOffsets(source);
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
  let start = offsets[index];
  let end = offsets[index + needle.length - 1] + 1;
  // a link cut in two isn't recognized as one, so its target would be read too
  for (const link of source.matchAll(LINK)) {
    const from = link.index ?? 0;
    const to = from + link[0].length;
    const isInside = from <= start && end <= to;
    if (from < end && to > start && !isInside) {
      start = Math.min(start, from);
      end = Math.max(end, to);
    }
  }
  return { start, end };
}

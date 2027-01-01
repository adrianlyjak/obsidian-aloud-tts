import { codeAndComments } from "./codeAndComments";
import { isSpeakable, NEW_BLOCK } from "./visibleText";

const RULE = /^[\s>]*([-*_])(?:\s*\1){2,}\s*$/;
const BLANK_OR_HEADING = /^[\s>]*(?:$|#{1,6}\s)/;
const QUOTED = /^\s*>/;
const PROPERTIES = /^---[ \t]*\r?\n[\s\S]*?\n---[ \t]*(?:\r?\n|$)/;

/**
 * Offsets of the lines in a note that playback can start from: the first line
 * of each paragraph, item, heading, code block, or comment. Starting inside a
 * comment or code block would hide its opening mark, and read it as ordinary
 * text.
 */
export function paragraphStarts(source: string): Set<number> {
  const starts = new Set<number>();
  const bodyStart = PROPERTIES.exec(source)?.[0].length ?? 0;
  const body = source.slice(bodyStart);
  const ranges = codeAndComments(body);
  let previous: string | null = null;
  let offset = 0;
  let next = 0;
  for (const line of body.split("\n")) {
    const from = offset;
    offset += line.length + 1;
    while (next < ranges.length && ranges[next].to <= from) {
      next++;
    }
    const range = ranges[next];
    if (range && range.from < from) {
      previous = range.kind === "span" ? line : null;
      continue;
    }
    const opened = range && range.from < offset ? range : undefined;
    const opensFence = opened?.kind === "fence";
    const opensComment = opened?.kind === "comment" && opened.to >= offset;
    const outsideComment =
      opened?.kind === "comment" || opened?.kind === "html"
        ? line.slice(0, opened.from - from) + line.slice(opened.to - from)
        : line;
    // the speech engine doesn't know HTML comments, so it would read one aloud
    const shown = opened?.kind === "html" ? outsideComment : line;
    const isStart =
      previous === null ||
      BLANK_OR_HEADING.test(previous) ||
      RULE.test(previous) ||
      NEW_BLOCK.test(line) ||
      (QUOTED.test(line) && !QUOTED.test(previous)) ||
      opensFence ||
      (opensComment && opened.from === from);
    if (
      isStart &&
      !RULE.test(line) &&
      (isSpeakable(shown) || opensFence || opensComment)
    ) {
      starts.add(bodyStart + from);
    }
    // a comment on its own line separates paragraphs
    previous = isSpeakable(line) && !isSpeakable(outsideComment) ? null : line;
  }
  return starts;
}

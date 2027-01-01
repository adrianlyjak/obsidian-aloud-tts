import { isSpeakable, NEW_BLOCK } from "./visibleText";

const RULE = /^[\s>]*([-*_])(?:\s*\1){2,}\s*$/;
const BLANK_OR_HEADING = /^[\s>]*(?:$|#{1,6}\s)/;
const QUOTED = /^\s*>/;
const PROPERTIES = /^---[ \t]*\r?\n[\s\S]*?\n---[ \t]*(?:\r?\n|$)/;

/**
 * Code and comments, found the way open-tts finds them, plus HTML comments. In
 * one pass, so that whichever starts first wins: escapes and link targets,
 * fenced blocks, inline code, unpaired backticks, comments.
 */
const CODE_OR_COMMENT =
  /\\.|\]\((?:[^()\s]|\([^()\s]*\))*|(?<fence>^[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(?<mark>`{3,}(?=[^`\n]*$)|~{3,}).*(?:[\r\n][\s\S]*?(?:^[ \t>]*\k<mark>[`~]*[ \t]*$|(?![\s\S]))|(?![\s\S])))|(?<span>(?<ticks>`+)(?!\n[ \t]*\r?\n)[^`](?:(?:(?!\n[ \t]*\r?\n)[\s\S])*?[^`])?\k<ticks>(?!`))|`+|(?<comment>%%[\s\S]*?(?:%%|(?![\s\S]))|<!--[\s\S]*?(?:-->|(?![\s\S])))/gm;

interface Range {
  from: number;
  to: number;
  isBlock: boolean;
}

function codeAndComments(source: string, bodyStart: number): Range[] {
  return [...source.slice(bodyStart).matchAll(CODE_OR_COMMENT)]
    .filter(({ groups }) => groups?.fence || groups?.span || groups?.comment)
    .map((match) => ({
      from: bodyStart + (match.index ?? 0),
      to: bodyStart + (match.index ?? 0) + match[0].length,
      isBlock: !match.groups?.span,
    }));
}

/**
 * Offsets of the lines in a note that playback can start from: the first line
 * of each paragraph, item, heading, code block, or comment. Starting inside a
 * comment or code block would hide its opening mark, and read it as ordinary
 * text.
 */
export function paragraphStarts(source: string): Set<number> {
  const starts = new Set<number>();
  const bodyStart = PROPERTIES.exec(source)?.[0].length ?? 0;
  const ranges = codeAndComments(source, bodyStart);
  let previous: string | null = null;
  let offset = bodyStart;
  let next = 0;
  for (const line of source.slice(bodyStart).split("\n")) {
    const from = offset;
    offset += line.length + 1;
    while (next < ranges.length && ranges[next].to <= from) {
      next++;
    }
    const range = ranges[next];
    if (range && range.from < from) {
      previous = range.isBlock ? null : line;
      continue;
    }
    const opensBlock =
      !!range?.isBlock && range.from < offset && range.to >= offset;
    const isStart =
      previous === null ||
      BLANK_OR_HEADING.test(previous) ||
      RULE.test(previous) ||
      NEW_BLOCK.test(line) ||
      (QUOTED.test(line) && !QUOTED.test(previous)) ||
      (opensBlock && range.from === from);
    if (isStart && !RULE.test(line) && (isSpeakable(line) || opensBlock)) {
      starts.add(from);
    }
    previous = line;
  }
  return starts;
}

/**
 * Code and comments, found the way open-tts finds them, plus HTML comments. In
 * one pass, so that whichever starts first wins: escapes and link targets,
 * fenced blocks, inline code, unpaired backticks, comments.
 */
const CODE_OR_COMMENT =
  /\\.|\]\((?:[^()\s]|\([^()\s]*\))*|(?<fence>^[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(?<mark>`{3,}(?=[^`\n]*$)|~{3,}).*(?:[\r\n][\s\S]*?(?:^[ \t>]*\k<mark>[`~]*[ \t]*$|(?![\s\S]))|(?![\s\S])))|(?<span>(?<ticks>`+)(?!\n[ \t]*\r?\n)[^`](?:(?:(?!\n[ \t]*\r?\n)[\s\S])*?[^`])?\k<ticks>(?!`))|`+|(?<comment>%%[\s\S]*?(?:%%|(?![\s\S])))|(?<html><!--[\s\S]*?(?:-->|(?![\s\S])))/gm;

export interface CodeOrComment {
  kind: "fence" | "span" | "comment" | "html";
  from: number;
  to: number;
}

const KINDS = ["fence", "span", "comment", "html"] as const;

/** Finds the code and comments in markdown that has no properties, in order */
export function codeAndComments(source: string): CodeOrComment[] {
  const found: CodeOrComment[] = [];
  for (const match of source.matchAll(CODE_OR_COMMENT)) {
    const kind = KINDS.find((name) => match.groups?.[name]);
    if (kind) {
      const from = match.index ?? 0;
      found.push({ kind, from, to: from + match[0].length });
    }
  }
  return found;
}

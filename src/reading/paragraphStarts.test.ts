import { describe, expect, it } from "vitest";
import { paragraphStarts } from "./paragraphStarts";

describe("paragraphStarts", () => {
  it.each([
    {
      name: "a comment's lines after its opening mark",
      source: "%%\nsecret\n\n![[Private]]\n%%\nAfter",
      starts: ["%%", "After"],
    },
    {
      name: "an HTML comment's lines",
      source: "Before <!-- a\n\nsecret -->\nAfter",
      starts: ["Before <!-- a", "After"],
    },
    {
      name: "the inside of a code block",
      source: "````md\n```\n\n![[Example]]\n```\n````\nAfter",
      starts: ["````md", "After"],
    },
    {
      name: "properties",
      source: "---\ntitle: A\n\ntags: b\n---\nText",
      starts: ["Text"],
    },
    {
      name: "rules and images",
      source:
        "One\n\n---\n\n![[photo.png|300]]\n\n![alt](https://a.b/c.png)\n\nTwo",
      starts: ["One", "Two"],
    },
    {
      name: "the later lines of a wrapped paragraph",
      source:
        "A long\nparagraph\n\nNext\n- item\n  more\n- item 2\n## Head\nText",
      starts: ["A long", "Next", "- item", "- item 2", "## Head", "Text"],
    },
    {
      name: "only real comments, not marks in code",
      source: "Use `%%` here\n\nAfter\n> [!info]\n> body",
      starts: ["Use `%%` here", "After", "> [!info]"],
    },
    {
      name: "a comment's lines after an escaped mark and a double-backtick span",
      source: "A \\%% b ``%%`` c\n\n%%\nsecret\n\n![[Private]]\n%%\n\nAfter",
      starts: ["A \\%% b ``%%`` c", "%%", "After"],
    },
    {
      name: "the rest of a code block that shows a fence in a list",
      source: "```md\n- ```\n\n![[Sample]]\n```\n\nAfter",
      starts: ["```md", "After"],
    },
    {
      name: "nothing after code written with three backticks inline",
      source: "```example```\n\nAfter",
      starts: ["```example```", "After"],
    },
    {
      name: "only the rule when a note opens with one",
      source: "---\n\nText\n\nMore",
      starts: ["Text", "More"],
    },
    {
      name: "all of an HTML comment, which would be read aloud",
      source: "One\n\n<!-- secret\n![[Private]]\n-->\n\n<!-- b -->\n\nAfter",
      starts: ["One", "After"],
    },
    {
      name: "only the comment when text follows it directly",
      source:
        "One\n\n<!-- draft -->\nTwo\n\n%% note %%\nThree\n\n<!-- c --> Four",
      starts: ["One", "Two", "%% note %%", "Three", "<!-- c --> Four"],
    },
    {
      name: "nothing in embedded notes",
      source: "Intro\n\n![[Note]]",
      starts: ["Intro", "![[Note]]"],
    },
  ])("skips $name", ({ source, starts }) => {
    expect(
      [...paragraphStarts(source)].map((at) => source.slice(at).split("\n")[0]),
    ).toEqual(starts);
  });
});

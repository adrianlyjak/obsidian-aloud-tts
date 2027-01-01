import { MarkdownView } from "obsidian";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { firstVisibleOffset } from "./readingSections";

interface FakeSection {
  source: string;
  html: string;
  top: number;
}

// jsdom has no layout: each section is 100px tall, with its text at its top
const original = Object.getOwnPropertyDescriptor(
  Range.prototype,
  "getBoundingClientRect",
);
beforeEach(() => {
  Range.prototype.getBoundingClientRect = function (): DOMRect {
    const el = this.startContainer.parentElement?.closest("[data-y]");
    return new DOMRect(0, Number(el?.getAttribute("data-y")), 100, 100);
  };
});
afterEach(() => {
  if (original) {
    Object.defineProperty(Range.prototype, "getBoundingClientRect", original);
  } else {
    // @ts-expect-error jsdom doesn't define it
    delete Range.prototype.getBoundingClientRect;
  }
});

/** The line playback starts from in a 900px tall reading view */
function startingLine(fakes: FakeSection[]): string {
  const data = fakes.map(({ source }) => source).join("\n\n");
  const containerEl = document.body.appendChild(document.createElement("div"));
  containerEl.getBoundingClientRect = () => new DOMRect(0, 0, 100, 900);
  let offset = 0;
  const sections = fakes.map(({ source, html, top }) => {
    const el = containerEl.appendChild(document.createElement("div"));
    el.dataset.y = `${top}`;
    el.append(
      ...Array.from(
        new DOMParser().parseFromString(html, "text/html").body.childNodes,
      ),
    );
    el.getBoundingClientRect = () => new DOMRect(0, top, 100, html ? 100 : 0);
    const start = { line: 0, offset };
    const end = { line: 0, offset: offset + source.length };
    offset = end.offset + 2;
    return { el, start, end };
  });
  const view = {
    data,
    containerEl,
    previewMode: { containerEl, renderer: { sections } },
  } as unknown as MarkdownView;
  return data.slice(firstVisibleOffset(view)).split("\n")[0];
}

describe("firstVisibleOffset", () => {
  const cutOff = { source: "Cut off.", html: "<p>Cut off.</p>", top: -50 };
  const next = { source: "Next.", html: "<p>Next.</p>" };
  it.each([
    {
      name: "the first paragraph that begins on screen",
      sections: [cutOff, { ...next, top: 60 }],
      line: "Next.",
    },
    {
      name: "the paragraph cut off at the top when the next is far down",
      sections: [cutOff, { ...next, top: 500 }],
      line: "Cut off.",
    },
    {
      name: "text after a rule and an unshown comment",
      sections: [
        cutOff,
        { source: "---", html: "<hr>", top: 60 },
        { source: "%%\nsecret\n%%", html: "", top: 160 },
        { ...next, top: 170 },
      ],
      line: "Next.",
    },
    {
      name: "text that shares a section with the comment before it",
      sections: [
        cutOff,
        { source: "%%\nsecret\n%%\nShown.", html: "<p>Shown.</p>", top: 60 },
      ],
      line: "Shown.",
    },
    {
      name: "a callout whose title isn't in the source",
      sections: [
        cutOff,
        {
          source: "> [!note]\n> First.\n>\n> Now we continue.",
          html: `<div class="callout-title">Note</div>
            <p>First.</p><p>Now we continue.</p>`,
          top: 60,
        },
      ],
      line: "> [!note]",
    },
  ])("starts from $name", ({ sections, line }) => {
    expect(startingLine(sections)).toBe(line);
  });
});

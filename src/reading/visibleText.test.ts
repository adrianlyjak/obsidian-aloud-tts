import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  startingTextOffset,
  visibleTextOffset,
  visibleTop,
} from "./visibleText";

// jsdom has no layout: each element's data-y stands in for where it's drawn
const original = Object.getOwnPropertyDescriptor(
  Range.prototype,
  "getBoundingClientRect",
);
beforeEach(() => {
  Range.prototype.getBoundingClientRect = function (): DOMRect {
    const el = this.startContainer.parentElement?.closest("[data-y]");
    return new DOMRect(0, Number(el?.getAttribute("data-y")), 100, 20);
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

function startingLine(html: string, source: string): string {
  const root = new DOMParser().parseFromString(html, "text/html").body;
  const start = visibleTextOffset(root, 0, source);
  return start === null ? "nothing" : source.slice(start).split("\n")[0];
}

describe("visibleTextOffset", () => {
  it.each([
    {
      name: "a paragraph inside a long callout, from its opening link",
      source:
        "> [!info] Title\n> First one.\n>\n> [Second](https://a.b) one,\n> on two lines.",
      html: `<div class="callout-title" data-y="-200">Title</div>
        <p data-y="-100">First one.</p>
        <p data-y="50"><a>Second</a> one, on two lines.</p>`,
      line: "> [Second](https://a.b) one,",
    },
    {
      name: "the copy on screen when an earlier item reads the same",
      source: "1. Yes\n2. No\n3. Yes\n4. Last",
      html: `<ol><li data-y="-90">Yes</li><li data-y="-60">No</li>
        <li data-y="10">Yes</li><li data-y="40">Last</li></ol>`,
      line: "3. Yes",
    },
    {
      name: "a word that's also the callout's type",
      source: "> [!info] Title\n> First.\n>\n> Info",
      html: `<div class="callout-title" data-y="-200">Title</div>
        <p data-y="-100">First.</p><p data-y="10">Info</p>`,
      line: "> Info",
    },
    {
      name: "an item whose text also spans the end of the one before",
      source: "- Step 1\n- 11\n- Done",
      html: `<ul><li data-y="-90">Step 1</li><li data-y="10">11</li>
        <li data-y="40">Done</li></ul>`,
      line: "- 11",
    },
    {
      name: "an item that reads like the two before it joined together",
      source: "- Yes\n- No\n- Yes no",
      html: `<ul><li data-y="-90">Yes</li><li data-y="-60">No</li>
        <li data-y="10">Yes no</li></ul>`,
      line: "- Yes no",
    },
    {
      name: "a paragraph that starts with brackets but isn't a task",
      source: "> Intro.\n>\n> [B] Second choice",
      html: `<p data-y="-90">Intro.</p><p data-y="10">[B] Second choice</p>`,
      line: "> [B] Second choice",
    },
    {
      name: "a whole table row",
      source: "| A | B |\n| - | - |\n| C | D |",
      html: `<table><tr data-y="-50"><th>A</th><th>B</th></tr>
        <tr data-y="10"><td>C</td><td>D</td></tr></table>`,
      line: "| C | D |",
    },
    {
      name: "text after an embed that contains the same words",
      source: "> Title\n> ![[Snippet]]\n>\n> Summary\n>\n> Summary",
      html: `<p data-y="-120">Title</p>
        <div class="internal-embed"><p data-y="-90">Summary</p></div>
        <p data-y="10">Summary</p><p data-y="50">Summary</p>`,
      line: "> Summary",
    },
    {
      name: "an embed, from the line that embeds it",
      source: "> Title\n>\n> ![[Snippet]]",
      html: `<p data-y="-90">Title</p>
        <div class="internal-embed"><p data-y="10">Elsewhere</p></div>`,
      line: "> ![[Snippet]]",
    },
    {
      name: "a paragraph with math, which renders without text",
      source: "> First.\n>\n> So $x^2$ is even.",
      html: `<p data-y="-90">First.</p>
        <p data-y="10">So <span class="math"></span> is even.</p>`,
      line: "> So $x^2$ is even.",
    },
    {
      name: "a paragraph starting with inline math",
      source: "> [!info] Title\n> First.\n>\n> $x^2$ is even.",
      html: `<div class="callout-title" data-y="-200">Title</div>
        <p data-y="-90">First.</p>
        <p data-y="10"><span class="math"></span> is even.</p>`,
      line: "> $x^2$ is even.",
    },
    {
      name: "a code block from its opening mark",
      source: "> First.\n>\n> ```js\n> a = 1\n>\n> b = 2\n> ```",
      html: `<p data-y="-90">First.</p>
        <pre data-y="10"><code>a = 1\n\nb = 2</code></pre>`,
      line: "> ```js",
    },
    {
      name: "a code block that a list item opens",
      source: "- ```md\n  Hello\n  ![[Sample]]\n  ```",
      html: `<ul><li><pre data-y="10"><code>Hello\n![[Sample]]</code></pre></li></ul>`,
      line: "- ```md",
    },
    {
      name: "an embed after one in a comment",
      source: "%%\n![[Private]]\n%%\n![[Public]]",
      html: `<div class="internal-embed"><p data-y="10">Hello</p></div>`,
      line: "![[Public]]",
    },
    {
      name: "text after a comment that isn't shown",
      source: "%%\nsecret\n%%\nAfter",
      html: `<p data-y="10">After</p>`,
      line: "After",
    },
    {
      name: "nothing when all the text is above the top",
      source: "Gone",
      html: `<p data-y="-90">Gone</p>`,
      line: "nothing",
    },
  ])("finds $name", ({ source, html, line }) => {
    expect(startingLine(html, source)).toBe(line);
  });

  it("picks the first matching line after an embed instead of a later duplicate", () => {
    const source = "> Title\n> ![[Snippet]]\n>\n> Summary\n>\n> Summary";
    const html = `<p data-y="-120">Title</p>
      <div class="internal-embed"><p data-y="-90">Summary</p></div>
      <p data-y="10">Summary</p><p data-y="50">Summary</p>`;
    const root = new DOMParser().parseFromString(html, "text/html").body;
    expect(visibleTextOffset(root, 0, source)).toBe(
      source.indexOf("> Summary"),
    );
  });
});

describe("startingTextOffset", () => {
  const source = "> First.\n>\n> Second.\n>\n> Third.";
  it.each([
    {
      name: "skips a paragraph cut off at the top",
      ys: [-10, 30, 60],
      line: "> Second.",
    },
    {
      name: "takes one that begins right at the top",
      ys: [0, 30, 60],
      line: "> First.",
    },
    {
      name: "finds nothing when the next one begins too far down",
      ys: [-10, 300, 400],
      line: null,
    },
  ])("$name", ({ ys, line }) => {
    const html = ["First.", "Second.", "Third."]
      .map((text, i) => `<p data-y="${ys[i]}">${text}</p>`)
      .join("");
    const root = new DOMParser().parseFromString(html, "text/html").body;
    const start = startingTextOffset(root, 0, 200, source);
    expect(start === null ? null : source.slice(start).split("\n")[0]).toBe(
      line,
    );
  });
});

describe("visibleTop", () => {
  it("skips the part of the note under a phone's header", () => {
    const view = document.createElement("div");
    const header = view.appendChild(document.createElement("div"));
    header.className = "view-header";
    const note = view.appendChild(document.createElement("div"));
    header.getBoundingClientRect = () => new DOMRect(0, 0, 100, 90);
    note.getBoundingClientRect = () => new DOMRect(0, 40, 100, 800);
    expect(visibleTop(view, note)).toBe(90);
  });

  it("skips the part under the status bar once the header slides away", () => {
    const view = document.createElement("div");
    view.style.setProperty("--safe-area-inset-top", "52px");
    const header = view.appendChild(document.createElement("div"));
    header.className = "view-header";
    const note = view.appendChild(document.createElement("div"));
    header.getBoundingClientRect = () => new DOMRect(0, -64, 100, 64);
    note.getBoundingClientRect = () => new DOMRect(0, 0, 100, 800);
    expect(visibleTop(view, note)).toBe(52);
  });
});

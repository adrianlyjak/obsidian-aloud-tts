import { afterEach, describe, expect, it } from "vitest";
import { scrollRangeIntoView } from "./scrollRangeIntoView";

/** Tabs and toolbars above the note */
const HEADER = 100;

interface Box {
  /** position in the parent scroller's content, or on screen for the outermost */
  top: number;
  height: number;
  scrollTop?: number;
}

/** jsdom has no layout, so each scroller gets its size and position from a Box */
function addScroller(parent: Element, box: Box): HTMLElement {
  const scroller = document.createElement("div");
  scroller.style.overflowY = "auto";
  parent.append(scroller);
  Object.defineProperty(scroller, "clientHeight", { value: box.height });
  Object.defineProperty(scroller, "scrollHeight", { value: 5000 });
  scroller.scrollTop = box.scrollTop ?? 0;
  scroller.scrollTo = ((options: ScrollToOptions) => {
    scroller.scrollTop = Math.max(0, options.top ?? 0);
  }) as typeof scroller.scrollTo;
  scroller.getBoundingClientRect = () =>
    new DOMRect(0, screenTop(parent, box.top), 400, box.height);
  return scroller;
}

function screenTop(parent: Element, top: number): number {
  return parent === document.body
    ? top
    : parent.getBoundingClientRect().top + top - parent.scrollTop;
}

function addSentence(scroller: Element, box: Box): Range {
  const paragraph = document.createElement("p");
  paragraph.textContent = "One sentence in a long paragraph.";
  scroller.append(paragraph);
  const range = document.createRange();
  range.selectNodeContents(paragraph.firstChild!);
  range.getBoundingClientRect = () =>
    new DOMRect(0, screenTop(scroller, box.top), 400, box.height);
  return range;
}

function setup(sentence: Box, scrollTop = 0) {
  const pane = { top: HEADER, height: 600, scrollTop };
  const scroller = addScroller(document.body, pane);
  return { scroller, range: addSentence(scroller, sentence) };
}

const CENTERED = HEADER + 280;

describe("scrollRangeIntoView", () => {
  afterEach(() => document.body.replaceChildren());

  it.each([
    ["below the screen", 1300, 0],
    ["at the bottom edge, where the status bar is", 560, 0],
    ["above the screen", 500, 2000],
  ])("centers a sentence that's %s", (_, top, scrollTop) => {
    const { range } = setup({ top, height: 40 }, scrollTop);
    expect(scrollRangeIntoView(range)).toBe(true);
    expect(range.getBoundingClientRect().top).toEqual(CENTERED);
  });

  it("doesn't move a sentence that's comfortably visible", () => {
    const { scroller, range } = setup({ top: 70, height: 40 });
    expect(scrollRangeIntoView(range)).toBe(false);
    expect(scroller.scrollTop).toEqual(0);
  });

  it("reports no scroll when the note can't scroll further", () => {
    const { range } = setup({ top: 10, height: 40 });
    expect(scrollRangeIntoView(range)).toBe(false);
  });

  it("doesn't scroll for hidden text, e.g. in a collapsed callout", () => {
    const { scroller, range } = setup({ top: 0, height: 0 }, 2000);
    range.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
    expect(scrollRangeIntoView(range)).toBe(false);
    expect(scroller.scrollTop).toEqual(2000);
  });

  it("shows the start of text taller than the screen", () => {
    const { range } = setup({ top: 500, height: 900 });
    scrollRangeIntoView(range);
    expect(range.getBoundingClientRect().top).toEqual(HEADER + 64);
  });

  it("scrolls both an embed with its own scrollbar and the note around it", () => {
    const note = addScroller(document.body, { top: HEADER, height: 600 });
    const embed = addScroller(note, { top: 1000, height: 300 });
    const range = addSentence(embed, { top: 1200, height: 40 });
    scrollRangeIntoView(range);
    expect(range.getBoundingClientRect().top).toEqual(CENTERED);
    expect(embed.scrollTop).toEqual(1070);
  });
});

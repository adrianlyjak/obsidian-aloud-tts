import { MarkdownView } from "obsidian";
import { AudioStore, AudioTextChunk } from "open-tts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SENTENCE_HIGHLIGHT, SentenceHighlighter } from "./SentenceHighlighter";

describe("SentenceHighlighter", () => {
  let highlights: Map<string, { range: Range }>;
  let applyScroll: ReturnType<typeof vi.fn>;
  let player: { autoScrollEnabled: boolean };
  let highlighter: SentenceHighlighter;

  beforeEach(() => {
    highlights = new Map();
    vi.stubGlobal("CSS", { highlights });
    vi.stubGlobal(
      "Highlight",
      class {
        constructor(public range: Range) {}
      },
    );
    // jsdom has no layout
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    applyScroll = vi.fn();
    player = { autoScrollEnabled: false };
    highlighter = new SentenceHighlighter(player as AudioStore);
  });
  afterEach(() => {
    highlighter.clear();
    vi.unstubAllGlobals();
    // @ts-expect-error jsdom doesn't define it
    delete Range.prototype.getBoundingClientRect;
    document.body.replaceChildren();
  });

  /** A reading view with one section per paragraph, none of them drawn yet */
  function note(...paragraphs: string[]) {
    const containerEl = document.body.appendChild(
      document.createElement("div"),
    );
    let offset = 0;
    const sections = paragraphs.map((text, line) => {
      const el = document.createElement("p");
      el.textContent = text;
      const start = { line, offset };
      offset += text.length;
      const end = { line, offset };
      return { el, rendered: false, start, end };
    });
    const view = {
      previewMode: { containerEl, renderer: { sections }, applyScroll },
    } as unknown as MarkdownView;
    const draw = (index: number) => {
      sections[index].rendered = true;
      containerEl.append(sections[index].el);
    };
    const chunk = (index: number, text = paragraphs[index]) => {
      const start =
        sections[index].start.offset + paragraphs[index].indexOf(text);
      const end = start + text.length;
      return new AudioTextChunk({ rawText: text, start, end });
    };
    return { view, draw, chunk, elements: sections.map(({ el }) => el) };
  }

  const highlighted = () => highlights.get(SENTENCE_HIGHLIGHT)?.range;

  it("highlights the spoken sentence, and removes it when playback ends", () => {
    const { view, draw, chunk } = note("One here. Two here.");
    draw(0);
    highlighter.show(view, chunk(0, "Two here."));
    expect(highlighted()?.toString()).toBe("Two here.");
    highlighter.show(view, null);
    expect(highlighted()).toBeUndefined();
  });

  it("moves on to the second copy of a repeated sentence", () => {
    const { view, draw, chunk } = note("Again. Again.");
    draw(0);
    highlighter.show(view, chunk(0, "Again."));
    highlighter.show(view, null); // the next one is loading
    highlighter.show(view, chunk(0, "Again."));
    expect(highlighted()?.startOffset).toBe("Again. ".length);
  });

  it("scrolls to a sentence too far away to be drawn, then highlights it", async () => {
    player.autoScrollEnabled = true;
    const { view, draw, chunk } = note("One.", "Two.");
    draw(0);
    highlighter.show(view, chunk(1));
    expect(applyScroll).toHaveBeenCalledWith(1);
    draw(1);
    await vi.waitFor(() => expect(highlighted()?.toString()).toBe("Two."));
  });

  it("leaves the page where it is when autoscroll is off", () => {
    const { view, chunk } = note("One.", "Two.");
    highlighter.show(view, chunk(1));
    expect(applyScroll).not.toHaveBeenCalled();
  });
});

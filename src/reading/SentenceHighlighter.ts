import { MarkdownView } from "obsidian";
import { AudioStore, AudioTextChunk } from "open-tts";
import { findTextRange } from "./findTextRange";
import { HighlightPainter, highlightPainterFor } from "./highlightRegistry";
import { findReadingRoot, renderSectionOf } from "./readingSections";
import { scrollRangeIntoView } from "./scrollRangeIntoView";

/** CSS Highlight API registry name, styled with ::highlight() in styles.css */
export const SENTENCE_HIGHLIGHT = "tts-reading-sentence";

/**
 * Highlights the sentence being spoken in Reading View, where editor
 * decorations can't reach, and scrolls to it when autoscroll is on.
 */
export class SentenceHighlighter {
  private chunk: AudioTextChunk | null = null;
  private previous: {
    root: Element;
    chunk: AudioTextChunk;
    sentence: Range;
  } | null = null;
  /** paints in the window showing the note; null when nothing is painted */
  private painter: HighlightPainter | null = null;
  private needsScroll = false;
  private wasAutoScrolling = false;
  /** Obsidian drops and redraws sections as they leave and enter the screen */
  private sections = new MutationObserver(() => this.paint());
  private view: MarkdownView | null = null;

  constructor(private player: AudioStore) {}

  /** Shows `chunk` in `view`, or nothing when either is null */
  show(view: MarkdownView | null, chunk: AudioTextChunk | null): void {
    if (!view || !chunk) {
      this.clear();
      return;
    }
    if (this.view !== view) {
      this.clear();
      this.view = view;
      this.sections.observe(view.previewMode.containerEl, {
        childList: true,
        subtree: true,
      });
    }
    const autoScroll = this.player.autoScrollEnabled;
    if (this.chunk !== chunk || (autoScroll && !this.wasAutoScrolling)) {
      this.needsScroll = autoScroll;
    }
    this.wasAutoScrolling = autoScroll;
    this.chunk = chunk;
    this.paint();
    if (this.needsScroll) {
      // not drawn yet: once it is, the observer paints it and scrolls to it
      renderSectionOf(view, chunk);
    }
  }

  clear(): void {
    this.sections.disconnect();
    this.view = null;
    this.chunk = null;
    this.needsScroll = false;
    this.unpaint();
  }

  private unpaint(): void {
    this.painter?.delete(SENTENCE_HIGHLIGHT);
    this.painter = null;
  }

  private paint(): void {
    const root =
      this.view && this.chunk ? findReadingRoot(this.view, this.chunk) : null;
    const painter = root && highlightPainterFor(root);
    if (this.painter?.window !== painter?.window) {
      this.unpaint(); // e.g. the note moved to a pop-out window
    }
    if (!root || !painter || !this.chunk) {
      return;
    }
    this.painter = painter;
    const sentence = this.findSentence(root, this.chunk);
    painter.set(SENTENCE_HIGHLIGHT, sentence ?? wholeRoot(root));
    if (!this.needsScroll) {
      return;
    }
    this.needsScroll = false;
    if (sentence) {
      scrollRangeIntoView(sentence);
    } else {
      // where the sentence is isn't known, so move no more than needed
      root.scrollIntoView({ block: "nearest" });
    }
  }

  /** Prefers the copy after the last sentence, as a note can repeat itself */
  private findSentence(root: Element, chunk: AudioTextChunk): Range | null {
    const last = this.previous?.root === root ? this.previous : null;
    if (last?.chunk === chunk && root.contains(last.sentence.startContainer)) {
      return last.sentence;
    }
    const sentence =
      findTextRange(root, chunk.text, { after: last?.sentence }) ??
      findTextRange(root, chunk.text);
    if (sentence) {
      this.previous = { root, chunk, sentence };
    }
    return sentence;
  }
}

function wholeRoot(root: Element): Range {
  const range = root.ownerDocument.createRange();
  range.selectNodeContents(root);
  return range;
}

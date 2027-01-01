import { MarkdownView } from "obsidian";
import { AudioStore, AudioTextChunk } from "open-tts";
import { findTextRange } from "./findTextRange";
import { HighlightPainter, highlightPainterFor } from "./highlightRegistry";
import {
  findReadingRange,
  noteElement,
  renderSectionOf,
} from "./readingSections";
import { scrollRangeIntoView } from "./scrollRangeIntoView";

/** CSS Highlight API registry name, styled with ::highlight() in styles.css */
export const SENTENCE_HIGHLIGHT = "tts-reading-sentence";

interface Match {
  chunk: AudioTextChunk;
  sentence: Range;
  /** differs from the range's text once the match has been redrawn */
  text: string;
}

/**
 * Highlights the sentence being spoken in Reading View, where editor
 * decorations can't reach, and scrolls to it when autoscroll is on.
 */
export class SentenceHighlighter {
  private chunk: AudioTextChunk | null = null;
  private previous: Match | null = null;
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
      this.sections.observe(noteElement(view), {
        childList: true,
        subtree: true,
      });
    }
    const autoScroll = this.player.autoScrollEnabled;
    if (!autoScroll) {
      this.needsScroll = false;
    } else if (this.chunk !== chunk || !this.wasAutoScrolling) {
      this.needsScroll = true;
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
    const within =
      this.view && this.chunk ? findReadingRange(this.view, this.chunk) : null;
    const painter = within && highlightPainterFor(within.startContainer);
    if (this.painter?.window !== painter?.window) {
      this.unpaint(); // e.g. the note moved to a pop-out window
    }
    if (!within || !this.chunk) {
      return;
    }
    const sentence = this.findSentence(within, this.chunk);
    this.painter = painter;
    painter?.set(SENTENCE_HIGHLIGHT, sentence ?? within);
    if (!this.needsScroll) {
      return;
    }
    this.needsScroll = false;
    if (sentence) {
      scrollRangeIntoView(sentence);
    } else {
      // where the sentence is isn't known, so move no more than needed
      const { startContainer } = within;
      (startContainer as Element).scrollIntoView({ block: "nearest" });
    }
  }

  /** Prefers the copy after the last sentence, as a note can repeat itself */
  private findSentence(within: Range, chunk: AudioTextChunk): Range | null {
    const last = this.previous;
    const isSameChunk = last?.chunk === chunk;
    if (
      isSameChunk &&
      last.sentence.toString() === last.text &&
      // the same note can be open in two panes
      within.commonAncestorContainer.contains(last.sentence.startContainer)
    ) {
      return last.sentence;
    }
    const isAfterLast =
      !!last &&
      last.chunk.start < chunk.start &&
      last.sentence.startContainer.ownerDocument ===
        within.startContainer.ownerDocument;
    const sentence = findTextRange(
      within,
      chunk.text,
      isAfterLast ? last.sentence : undefined,
    );
    if (sentence) {
      this.previous = { chunk, sentence, text: sentence.toString() };
    }
    return sentence;
  }
}

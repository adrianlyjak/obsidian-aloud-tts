import { Editor } from "obsidian";
import { BlockInfo, EditorView } from "@codemirror/view";
import { paragraphStarts } from "./paragraphStarts";
import {
  startingTextOffset,
  startLimit,
  visibleTextOffset,
  visibleTop,
} from "./visibleText";

/**
 * Source offset of the text at the top of the screen when the editor's cursor is
 * scrolled out of view, or null while the cursor is visible.
 */
export function offscreenCursorStart(editor: Editor): number | null {
  // @ts-expect-error Obsidian doesn't publish the CodeMirror view
  const cm = editor.cm as EditorView | undefined;
  // Reading View keeps the editor around, but hidden
  if (!cm?.dom.isShown()) {
    return null;
  }
  const viewEl =
    cm.dom.closest<HTMLElement>(".workspace-leaf-content") ?? cm.dom;
  const top = visibleTop(viewEl, cm.scrollDOM);
  const bottom = cm.scrollDOM.getBoundingClientRect().bottom;
  // inside a tall widget, such as a table, this is the whole widget's box
  const cursor = cm.coordsAtPos(cm.state.selection.main.head);
  if (
    cursor &&
    cursor.bottom > top &&
    cursor.top > top - cm.defaultLineHeight &&
    cursor.top < bottom
  ) {
    return null;
  }

  return (
    firstStartingOffset(cm, top, startLimit(top, cm.scrollDOM)) ??
    firstVisibleOffset(cm, top)
  );
}

/** Offset of the first paragraph that begins between `top` and `limit` */
function firstStartingOffset(
  cm: EditorView,
  top: number,
  limit: number,
): number | null {
  const { doc } = cm.state;
  const starts = paragraphStarts(doc.toString());
  let block = cm.lineBlockAtHeight(top + 1 - cm.documentTop);
  while (block.top + cm.documentTop <= limit) {
    const source = doc.sliceString(block.from, block.to);
    const widget = widgetAt(cm, block);
    if (widget) {
      const inWidget = startingTextOffset(widget, top, limit, source);
      if (inWidget !== null) {
        return block.from + inWidget;
      }
    } else if (starts.has(block.from)) {
      const textTop =
        cm.coordsAtPos(block.from, 1)?.top ?? block.top + cm.documentTop;
      if (textTop >= top - 1) {
        return textTop <= limit ? block.from : null;
      }
    }
    if (block.to >= doc.length) {
      break;
    }
    block = cm.lineBlockAt(block.to + 1);
  }
  return null;
}

/** Offset of the first text at least partly below `top` */
function firstVisibleOffset(cm: EditorView, top: number): number {
  const { doc } = cm.state;
  let block = cm.lineBlockAtHeight(top + 1 - cm.documentTop);
  let widget = widgetAt(cm, block);
  while (widget) {
    const source = doc.sliceString(block.from, block.to);
    const inWidget = visibleTextOffset(widget, top, source);
    if (inWidget !== null) {
      return block.from + inWidget;
    }
    if (block.to >= doc.length) {
      break;
    }
    block = cm.lineBlockAt(block.to + 1);
    widget = widgetAt(cm, block);
  }
  return block.from;
}

/**
 * The element that draws several source lines as one, such as a callout or
 * table. A folded heading also spans lines, but is an ordinary line.
 */
function widgetAt(cm: EditorView, block: BlockInfo): HTMLElement | null {
  if (cm.state.doc.lineAt(block.from).to >= block.to) {
    return null;
  }
  const { node, offset } = cm.domAtPos(block.from, 1);
  const widget = node.childNodes[offset] as HTMLElement | undefined;
  return node === cm.contentDOM && widget?.classList ? widget : null;
}

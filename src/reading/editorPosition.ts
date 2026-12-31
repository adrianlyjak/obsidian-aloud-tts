import { Editor } from "obsidian";
import { EditorSelection } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { visibleTextOffset, visibleTop } from "./visibleText";

/**
 * Source offset of the first text on screen when the editor's cursor is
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

  const { doc } = cm.state;
  let block = cm.lineBlockAtHeight(top + 1 - cm.documentTop);
  while (doc.lineAt(block.from).to < block.to) {
    // several source lines drawn as one: a widget such as a callout or table,
    // or a folded heading, which is an ordinary line
    const { node, offset } = cm.domAtPos(block.from, 1);
    const widget = node.childNodes[offset] as HTMLElement | undefined;
    if (node !== cm.contentDOM || !widget?.classList) {
      break;
    }
    const source = doc.sliceString(block.from, block.to);
    const inWidget = visibleTextOffset(widget, top, source);
    if (inWidget !== null) {
      return block.from + inWidget;
    }
    if (block.to >= doc.length) {
      break;
    }
    block = cm.lineBlockAt(block.to + 1);
  }
  if (
    doc.lineAt(block.from).to === block.to &&
    block.height > cm.defaultLineHeight * 1.5
  ) {
    const contentRect = cm.contentDOM.getBoundingClientRect();
    const pos = cm.posAtCoords({ x: contentRect.left + 8, y: top + 1 }, false);
    if (pos > block.from && pos <= block.to) {
      return cm.moveToLineBoundary(EditorSelection.cursor(pos), false, true)
        .head;
    }
  }
  return block.from;
}

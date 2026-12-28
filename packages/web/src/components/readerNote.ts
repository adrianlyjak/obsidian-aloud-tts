import type { EditorView } from "@codemirror/view";
import type { NoteHeading, ReaderNote } from "open-tts";

// The standalone editor has no Obsidian metadata cache.
export function webReaderNote(editor: EditorView): ReaderNote {
  const { doc, selection } = editor.state;
  const headings: NoteHeading[] = [];
  let fence = "";
  for (let i = 1; i <= doc.lines; i++) {
    const { text, from } = doc.line(i);
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(text)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence) && text.trim() === marker) fence = "";
      continue;
    }
    if (fence) continue;
    const match = /^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/.exec(text);
    if (match)
      headings.push({
        level: match[1].length,
        title: match[2].replace(/\s+#+$/, ""),
        offset: from,
      });
  }
  return { name: "Editor", start: selection.main.from, headings };
}

import * as React from "react";
import { cleanMarkup, NoteHeading, ReaderNote } from "open-tts";

interface Section {
  offset: number;
  path: NoteHeading[];
}

// Map only section boundaries. Markdown removal changes every later character offset.
function sectionPaths(
  note: ReaderNote,
  raw: string,
  start: number,
  text: string,
): Section[] {
  const sections: Section[] = [];
  let path: NoteHeading[] = [];
  let cursor = 0;
  let previous = 0;
  for (const heading of note.headings) {
    const relative = heading.offset - start;
    if (relative > 0 && relative >= raw.length) break;
    if (relative > 0) {
      const block = cleanMarkup(raw.slice(previous, relative)).trim();
      const match = text.indexOf(block, cursor);
      if (match < 0) break;
      cursor = match + block.length;
      previous = relative;
    }
    path = path.filter((item) => item.level < heading.level);
    path.push(heading);
    if (!cursor) sections.length = 0;
    sections.push({ offset: cursor, path });
  }
  return sections;
}

export function ReaderLocation({
  note,
  raw = "",
  start = note?.start ?? 0,
  text,
  position,
}: {
  note?: ReaderNote;
  raw?: string;
  start?: number;
  text: string;
  position: number;
}): React.ReactElement | null {
  const sections = React.useMemo(
    () => (note ? sectionPaths(note, raw, start, text) : []),
    [note, raw, start, text],
  );
  if (!note) return null;
  let low = 0,
    high = sections.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (sections[mid].offset <= position) low = mid + 1;
    else high = mid;
  }
  const path = sections[low - 1]?.path ?? [];
  return <Breadcrumb name={note.name} path={path} />;
}

const Breadcrumb = React.memo(function Breadcrumb({
  name,
  path,
}: {
  name: string;
  path: NoteHeading[];
}): React.ReactElement {
  const labels = path.map((h) => ({
    level: h.level,
    title: cleanMarkup(h.title).trim() || h.title,
  }));
  const full = [name, ...labels.map((h) => `H${h.level} ${h.title}`)].join(
    " › ",
  );
  return (
    <ol
      aria-label="Reading location"
      className="tts-focus-path"
      data-compact={labels.length >= 3 || undefined}
      title={full}
    >
      <li>
        <bdi>{name}</bdi>
      </li>
      {labels.map(({ level, title }, index) => (
        <li
          key={level}
          aria-current={index === labels.length - 1 ? "location" : undefined}
        >
          <span aria-hidden="true">›</span>
          <small>H{level}</small>
          <bdi>{title}</bdi>
        </li>
      ))}
    </ol>
  );
});

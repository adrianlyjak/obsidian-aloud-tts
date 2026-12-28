import { validTimings, type WordTiming } from "./wordTiming";

export function wordSpans(text: string): { start: number; end: number }[] {
  if (typeof Intl.Segmenter === "function") {
    return Array.from(
      new Intl.Segmenter(undefined, { granularity: "word" }).segment(text),
    )
      .filter((part) => part.isWordLike)
      .map(({ index, segment }) => ({
        start: index,
        end: index + segment.length,
      }));
  }
  return Array.from(text.matchAll(/\S+/gu), (match) => ({
    start: match.index!,
    end: match.index! + match[0].length,
  }));
}

export function characterTimings(
  text: string,
  alignment: unknown,
): WordTiming[] | undefined {
  if (
    !alignment ||
    typeof alignment !== "object" ||
    !("characters" in alignment) ||
    !("character_start_times_seconds" in alignment)
  )
    return;
  const { characters, character_start_times_seconds: times } = alignment;
  if (
    !Array.isArray(characters) ||
    !Array.isArray(times) ||
    !times.every((time: unknown): time is number => typeof time === "number") ||
    times.length !== characters.length ||
    !characters.every((c) => typeof c === "string") ||
    characters.join("") !== text
  )
    return;
  const offsets = new Map<number, number>();
  let offset = 0;
  characters.forEach((c: string, i: number) => {
    offsets.set(offset, times[i]);
    offset += c.length;
  });
  const marks = wordSpans(text).map((span) => ({
    ...span,
    seconds: offsets.get(span.start) ?? NaN,
  }));
  return validTimings(text, marks) ? marks : undefined;
}

export function pollyTimings(
  text: string,
  lines: string,
): WordTiming[] | undefined {
  const bytes = new TextEncoder().encode(text);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const marks: WordTiming[] = [];
  let byte = 0,
    offset = 0;
  for (const line of lines.trim().split("\n")) {
    const mark: unknown = JSON.parse(line);
    if (
      !mark ||
      typeof mark !== "object" ||
      !("type" in mark) ||
      mark.type !== "word" ||
      !("value" in mark) ||
      typeof mark.value !== "string" ||
      !("start" in mark) ||
      typeof mark.start !== "number" ||
      !("end" in mark) ||
      typeof mark.end !== "number" ||
      !("time" in mark) ||
      !Number.isInteger(mark.start) ||
      !Number.isInteger(mark.end) ||
      mark.start < byte ||
      mark.end > bytes.length ||
      typeof mark.time !== "number"
    )
      return;
    const start =
      offset + decoder.decode(bytes.subarray(byte, mark.start)).length;
    const value = decoder.decode(bytes.subarray(mark.start, mark.end));
    if (value !== mark.value) return;
    offset = start + value.length;
    byte = mark.end;
    marks.push({ start, end: offset, seconds: mark.time / 1000 });
  }
  return validTimings(text, marks) ? marks : undefined;
}

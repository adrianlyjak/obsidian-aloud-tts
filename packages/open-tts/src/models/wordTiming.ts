/// <reference lib="es2022.intl" />

/** Half-open UTF-16 offsets into the synthesis input, relative media seconds. */
export interface WordTiming {
  readonly start: number;
  readonly end: number;
  readonly seconds: number;
}

export function validTimings(
  text: string,
  marks: unknown,
  duration = Infinity,
): marks is WordTiming[] {
  if (!Array.isArray(marks) || !marks.length) return false;
  let end = 0,
    seconds = -1;
  const meaningful = /[\p{L}\p{N}]/u;
  for (const mark of marks as unknown[]) {
    if (
      !mark ||
      typeof mark !== "object" ||
      !("start" in mark) ||
      typeof mark.start !== "number" ||
      !("end" in mark) ||
      typeof mark.end !== "number" ||
      !("seconds" in mark) ||
      typeof mark.seconds !== "number" ||
      !Number.isInteger(mark.start) ||
      !Number.isInteger(mark.end) ||
      mark.start < end ||
      mark.end <= mark.start ||
      mark.end > text.length ||
      !Number.isFinite(mark.seconds) ||
      mark.seconds < 0 ||
      mark.seconds <= seconds ||
      mark.seconds >= duration ||
      meaningful.test(text.slice(end, mark.start))
    )
      return false;
    end = mark.end;
    seconds = mark.seconds;
  }
  return !meaningful.test(text.slice(end));
}

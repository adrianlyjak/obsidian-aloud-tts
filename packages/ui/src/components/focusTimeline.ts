import { validTimings, WordTiming, wordSpans } from "open-tts";

export type Mode = "Word" | "Phrase" | "Sentence";
export interface ReadingUnit extends WordTiming {
  sentence: number;
  sentenceEnd: number;
}

export const SILENT_BASE_WPM = 220;

export function silentTimeline(text: string): {
  words: WordTiming[];
  duration: number;
} {
  const spans = wordSpans(text);
  let duration = 0;
  const words = spans.map((span, i) => {
    const seconds = duration;
    const gap = text.slice(span.end, spans[i + 1]?.start);
    duration +=
      (60 / SILENT_BASE_WPM) *
      (1 +
        (/[.!?。！？؟\n]/u.test(gap) ? 0.75 : /[,;:،؛]/u.test(gap) ? 0.35 : 0));
    return { ...span, seconds };
  });
  return { words, duration };
}

export function audioTimeline(
  text: string,
  marks: readonly WordTiming[] | undefined,
  duration: number | undefined,
  allowEstimate: boolean,
): readonly WordTiming[] {
  if (!duration || duration <= 0 || !Number.isFinite(duration)) return [];
  if (validTimings(text, marks, duration)) return marks;
  if (!allowEstimate) return [];

  // Fit punctuation-aware pacing to this section. Never cache estimates as speech marks.
  const timeline = silentTimeline(text);
  return timeline.words.map((word) => ({
    ...word,
    seconds: (word.seconds / timeline.duration) * duration,
  }));
}

export function readingUnits(
  text: string,
  words: readonly WordTiming[],
  mode: Mode,
): ReadingUnit[] {
  const units: ReadingUnit[] = [];
  const boundaries =
    typeof Intl.Segmenter === "function"
      ? Array.from(
          new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(
            text,
          ),
          (p) => p.index + p.segment.length,
        )
      : [text.length];
  let first = 0,
    sentence = 0;
  for (const boundary of boundaries) {
    let last = first;
    while (last < words.length && words[last].start < boundary) last++;
    for (let i = first; i < last; ) {
      let next = i + 1;
      if (mode === "Phrase") {
        const startsWithArticle = /^(a|an|the)$/i.test(
          text.slice(words[i].start, words[i].end),
        );
        const limit =
          last - i === 4 || (startsWithArticle && last - i > 4) ? 2 : 3;
        while (
          next < last &&
          next - i < limit &&
          !/[,;:!?،؛؟。！？\n]/u.test(
            text.slice(words[next - 1].start, words[next].start),
          ) &&
          words[next].seconds - words[next - 1].seconds < 0.8
        )
          next++;
      }
      const end = next === last ? boundary : words[next].start;
      units.push({
        start: i === first ? sentence : words[i].start,
        end,
        seconds: words[i].seconds,
        sentence,
        sentenceEnd: boundary,
      });
      i = next;
    }
    if (last > first) sentence = boundary;
    first = last;
  }
  return units;
}

export function unitIndex(
  units: readonly ReadingUnit[],
  seconds: number,
): number {
  let low = 0,
    high = units.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    // Media seeks can round down to the nearest microsecond.
    if (units[middle].seconds <= seconds + 1e-6) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

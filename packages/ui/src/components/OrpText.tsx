import * as React from "react";
import { wordSpans } from "open-tts";

const graphemes =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : undefined;

export function recognitionPoint(text: string): Intl.SegmentData | undefined {
  if (!graphemes) return;
  const parts = Array.from(graphemes.segment(text));
  const middle = (parts.length - 1) / 2;
  let best: Intl.SegmentData | undefined;
  let distance = Infinity;
  let cursor = 0;
  for (const { start, end } of wordSpans(text)) {
    const letters: number[] = [];
    while (cursor < parts.length && parts[cursor].index < end) {
      const { index, segment } = parts[cursor];
      if (index >= start && /\p{L}/u.test(segment)) letters.push(cursor);
      cursor++;
    }
    if (!letters.length) continue;
    // Favor the beginning slightly in Latin words. Use a central cluster elsewhere.
    const latin = letters.every((i) =>
      /\p{Script=Latin}/u.test(parts[i].segment),
    );
    const point =
      letters[Math.round((letters.length - 1) * (latin ? 0.4 : 0.5))];
    // A phrase gets one stable cue, near the middle of the whole unit.
    if (Math.abs(point - middle) < distance) {
      best = parts[point];
      distance = Math.abs(point - middle);
    }
  }
  return best;
}

export function OrpText({
  text,
  align = false,
}: {
  text: string;
  align?: boolean;
}): React.ReactElement {
  const point = React.useMemo(() => recognitionPoint(text), [text]);
  const pivot = React.useRef<HTMLSpanElement>(null);

  React.useLayoutEffect(() => {
    const letter = pivot.current;
    const line = letter?.parentElement;
    const stage = line?.parentElement;
    if (!align || !stage || !line || !letter) return;

    const position = (): void => {
      // Both boxes include the previous translation, so their difference is stable.
      const box = line.getBoundingClientRect();
      const glyph = letter.getBoundingClientRect();
      const shift = box.left + box.width / 2 - glyph.left - glyph.width / 2;
      const fits =
        box.width + 2 * Math.abs(shift) <= stage.getBoundingClientRect().width;
      line.style.setProperty("--tts-orp-shift", fits ? `${shift}px` : "0px");
      stage.toggleAttribute("data-unpinned", !fits);
    };
    position();
    const Observer = stage.ownerDocument.defaultView?.ResizeObserver;
    const observer = Observer && new Observer(position);
    observer?.observe(stage);
    observer?.observe(line);
    return () => {
      observer?.disconnect();
      line.style.removeProperty("--tts-orp-shift");
      stage.removeAttribute("data-unpinned");
    };
  }, [align, point]);

  if (!point) return <>{text}</>;
  return (
    <>
      {text.slice(0, point.index)}
      <span className="tts-focus-orp" ref={pivot}>
        {point.segment}
      </span>
      {text.slice(point.index + point.segment.length)}
    </>
  );
}

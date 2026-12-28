import { describe, expect, it } from "vitest";
import { characterTimings, pollyTimings } from "./focusTimings";
import { validTimings } from "./wordTiming";

describe("word timing", () => {
  it("rejects incomplete, reversed and corrupt cached marks", () => {
    const first = { start: 0, end: 2, seconds: 0.25 };
    const second = { start: 3, end: 5, seconds: 0.1 };
    for (const marks of [[first], [first, second], [null], [], [second]])
      expect(validTimings("go go", marks)).toBe(false);
  });
  it("maps UTF-8 Polly bytes and ElevenLabs characters into the same UTF-16 range", () => {
    const text = "🌱 نعم";
    const expected = [{ start: 3, end: 6, seconds: 0.2 }];
    expect(
      pollyTimings(
        text,
        JSON.stringify({
          type: "word",
          start: 5,
          end: 11,
          time: 200,
          value: "نعم",
        }),
      ),
    ).toEqual(expected);
    expect(
      characterTimings(text, {
        characters: Array.from(text),
        character_start_times_seconds: [0, 0.1, 0.2, 0.3, 0.4],
      }),
    ).toEqual(expected);
  });
});

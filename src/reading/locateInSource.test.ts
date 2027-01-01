import { describe, it, expect } from "vitest";
import { locateInSource } from "./locateInSource";

describe("locateInSource", () => {
  it("finds rendered text in markdown source despite formatting and link syntax", () => {
    const source =
      "# Title\n\nRead the **bold** claim in [[Zettels should be atomic|linked note]] now.";
    const found = locateInSource(source, "bold claim in linked note", 0);
    expect(found && source.slice(found.start, found.end)).toEqual(
      "bold** claim in [[Zettels should be atomic|linked note",
    );
  });

  it("searches from the given offset, so a repeated line resolves to the selected copy", () => {
    const source = "Same line here.\n\nSame line here.";
    const second = source.lastIndexOf("Same");
    expect(locateInSource(source, "Same line here.", second)?.start).toEqual(
      second,
    );
  });

  it.each([
    {
      name: "a number by its decimal point",
      source: "Took 120 mg, then 1.20 mg.",
      rendered: "1.20 mg",
      found: "1.20 mg",
    },
    {
      name: "a negative number",
      source: "Kept at -25°C.",
      rendered: "-25°C",
      found: "-25°C",
    },
    {
      name: "a fraction, not the same digits before it",
      source: "Use 12 cups of flour and 1/2 cup of oil.",
      rendered: "1/2 cup",
      found: "1/2 cup",
    },
    {
      name: "a percentage with its sign",
      source: "About 50% of it.",
      rendered: "50%",
      found: "50%",
    },
    {
      name: "a whole link as it is, for the engine to read",
      source: "See **the** [[Note#Part]] now.",
      rendered: "the Note > Part now",
      found: "the** [[Note#Part]] now",
    },
    {
      name: "text that starts inside a link, without its target",
      source: "[[Dr. Jones|your visit]] tomorrow",
      rendered: "visit tomorrow",
      found: "visit   tomorrow",
    },
    {
      name: "text that ends inside a link, without its target",
      source: "See [[Dr. Jones|your visit]]",
      rendered: "See your",
      found: "See             your",
    },
    {
      name: "a link's text without its target",
      source: "See [[Dr. Jones|visit]] now.",
      rendered: "visit",
      found: "visit",
    },
    {
      name: "a sentence between a lone bracket and a later link",
      source: "Press `Ctrl+[`.\n\nOnly this.\n\nA [link](https://a.b).",
      rendered: "Only this.",
      found: "Only this.",
    },
  ])("finds $name", ({ source, rendered, found }) => {
    const span = locateInSource(source, rendered, 0);
    expect(span?.text).toBe(found);
    expect(span && span.end - span.start).toBe(found.length);
  });
});

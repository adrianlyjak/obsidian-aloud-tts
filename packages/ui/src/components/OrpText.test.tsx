import * as React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { OrpText, recognitionPoint } from "./OrpText";

describe("Focus Reader recognition points", () => {
  it.each([
    ["I", "I"],
    ["go", "g"],
    ["the", "h"],
    ["“woods,”", "o"],
    ["can't", "a"],
    ["beneath", "n"],
    ["alignment", "g"],
    ["A forest", "r"],
    ["Beneath the canopy,", "h"],
    ["👩🏽‍💻 cafe\u0301", "a"],
    ["re\u0301el", "e\u0301"],
    ["مَرْحَبًا", "حَ"],
    ["東京駅", "京"],
    ["𐐀𐐁𐐂", "𐐁"],
    ["… 3.14 👋", undefined],
  ])("selects a whole letter in %s", (text, expected) => {
    expect(recognitionPoint(text)?.segment).toBe(expected);
  });

  it("preserves the exact input and chooses the central instance of repeated words", () => {
    const text = "«go go go!»";
    const { container } = render(<OrpText text={text} />);
    expect(container.textContent).toBe(text);
    expect(screen.getByText("g").previousSibling?.textContent).toBe("«go ");
  });
});

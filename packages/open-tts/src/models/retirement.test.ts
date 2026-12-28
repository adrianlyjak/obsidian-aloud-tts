import { describe, expect, it } from "vitest";
import {
  createModelRetiredError,
  getVisibleModelOptions,
  isModelRetired,
  type RetirableModel,
} from "./retirement";

describe("model retirement helpers", () => {
  const cutoff = Date.parse("2027-01-30T00:00:00Z");

  it.each([
    ["1ms before cutoff", cutoff - 1, false],
    ["exact UTC midnight cutoff", cutoff, true],
    ["1ms after cutoff", cutoff + 1, true],
  ])("isModelRetired at %s", (_label, now, expected) => {
    expect(isModelRetired("2027-01-30", now)).toBe(expected);
  });

  it("returns false for missing or invalid retirement dates", () => {
    expect(isModelRetired(undefined, cutoff)).toBe(false);
    expect(isModelRetired("not-a-date", cutoff)).toBe(false);
  });

  const models: readonly RetirableModel[] = [
    { label: "New Model", value: "new-model" },
    { label: "Old Model", value: "old-model", retiresOn: "2027-01-30" },
    {
      label: "Other Old Model",
      value: "other-old",
      retiresOn: "2027-01-30",
    },
    {
      label: "Hidden Old Model",
      value: "hidden-old",
      retiresOn: "2027-01-30",
      hidden: true,
    },
  ];

  it("labels retiring models and omits hidden unselected models before cutoff", () => {
    expect(getVisibleModelOptions(models, "new-model", cutoff - 1)).toEqual([
      { label: "New Model", value: "new-model" },
      { label: "Old Model (Retiring)", value: "old-model" },
      { label: "Other Old Model (Retiring)", value: "other-old" },
    ]);
  });

  it("shows a hidden retiring model when it is the saved selection before cutoff", () => {
    expect(getVisibleModelOptions(models, "hidden-old", cutoff - 1)).toEqual([
      { label: "New Model", value: "new-model" },
      { label: "Old Model (Retiring)", value: "old-model" },
      { label: "Other Old Model (Retiring)", value: "other-old" },
      { label: "Hidden Old Model (Retiring)", value: "hidden-old" },
    ]);
  });

  it("hides retired models on/after cutoff unless selected as a disabled row", () => {
    expect(getVisibleModelOptions(models, "new-model", cutoff)).toEqual([
      { label: "New Model", value: "new-model" },
    ]);
    expect(getVisibleModelOptions(models, "old-model", cutoff)).toEqual([
      { label: "New Model", value: "new-model" },
      { label: "Old Model (Retired)", value: "old-model", disabled: true },
    ]);
    expect(getVisibleModelOptions(models, "hidden-old", cutoff)).toEqual([
      { label: "New Model", value: "new-model" },
      {
        label: "Hidden Old Model (Retired)",
        value: "hidden-old",
        disabled: true,
      },
    ]);
  });

  it("creates a non-retryable HTTP 410 model_retired error", () => {
    const error = createModelRetiredError("Retired model message");
    expect(error.httpErrorCode).toBe(410);
    expect(error.ttsErrorCode()).toBe("model_retired");
    expect(error.ttsJsonMessage()).toBe("Retired model message");
    expect(error.isRetryable).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import {
  createModelUnavailableError,
  getRetiredModelReplacement,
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
    {
      label: "Old Model",
      value: "old-model",
      retiresOn: "2027-01-30",
      replacement: "new-model",
    },
    {
      label: "Other Old Model",
      value: "other-old",
      retiresOn: "2027-01-30",
      replacement: "new-model",
    },
  ];

  it("labels retiring models before cutoff", () => {
    expect(getVisibleModelOptions(models, cutoff - 1)).toEqual([
      { label: "New Model", value: "new-model" },
      { label: "Old Model (Retiring)", value: "old-model" },
      { label: "Other Old Model (Retiring)", value: "other-old" },
    ]);
  });

  it("omits retired models on/after cutoff", () => {
    expect(getVisibleModelOptions(models, cutoff)).toEqual([
      { label: "New Model", value: "new-model" },
    ]);
  });

  it("resolves replacement only on/after retirement cutoff", () => {
    expect(getRetiredModelReplacement(models, "old-model", cutoff - 1)).toBe(
      undefined,
    );
    expect(getRetiredModelReplacement(models, "old-model", cutoff)).toBe(
      "new-model",
    );
    expect(getRetiredModelReplacement(models, "new-model", cutoff)).toBe(
      undefined,
    );
  });

  it("creates a concise non-retryable HTTP 404 model_unavailable error", () => {
    const error = createModelUnavailableError(
      "Model old-model is unavailable. Switch to new-model in settings.",
    );
    expect(error.httpErrorCode).toBe(404);
    expect(error.ttsErrorCode()).toBe("model_unavailable");
    expect(error.message).toBe(
      "Request failed 'Model unavailable, switch in settings'",
    );
    expect(error.ttsJsonMessage()).toBe(
      "Model old-model is unavailable. Switch to new-model in settings.",
    );
    expect(error.isRetryable).toBe(false);
  });
});

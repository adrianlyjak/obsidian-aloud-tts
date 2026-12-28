import { TTSErrorInfo } from "./tts-model";

export interface SelectOption {
  label: string;
  value: string;
}

export interface RetirableModel {
  label: string;
  value: string;
  retiresOn?: string;
  replacement?: string;
}

/**
 * Returns true once UTC midnight on the stated YYYY-MM-DD date has been reached.
 */
export function isModelRetired(
  retiresOn: string | undefined,
  now: number = Date.now(),
): boolean {
  if (!retiresOn) {
    return false;
  }
  const cutoff = Date.parse(`${retiresOn}T00:00:00Z`);
  if (!Number.isFinite(cutoff)) {
    return false;
  }
  return now >= cutoff;
}

/**
 * Resolves a retired model to its replacement on or after its retirement date.
 */
export function getRetiredModelReplacement<T extends RetirableModel>(
  models: readonly T[],
  modelValue: string,
  now: number = Date.now(),
): string | undefined {
  const entry = models.find((model) => model.value === modelValue);
  if (entry?.replacement && isModelRetired(entry.retiresOn, now)) {
    return entry.replacement;
  }
  return undefined;
}

/**
 * Builds dropdown options for curated models with optional retirement dates.
 * - Before cutoff: retiring models show a "(Retiring)" suffix.
 * - On/after cutoff: retired models are omitted.
 */
export function getVisibleModelOptions<T extends RetirableModel>(
  models: readonly T[],
  now: number = Date.now(),
): SelectOption[] {
  const options: SelectOption[] = [];
  for (const model of models) {
    if (!model.retiresOn) {
      options.push({ label: model.label, value: model.value });
      continue;
    }

    if (!isModelRetired(model.retiresOn, now)) {
      options.push({
        label: `${model.label} (Retiring)`,
        value: model.value,
      });
    }
  }
  return options;
}

export function createModelUnavailableError(
  detailMessage: string,
  status: string = "Model unavailable, switch in settings",
): TTSErrorInfo {
  return new TTSErrorInfo(
    status,
    {
      error: {
        message: detailMessage,
        type: "invalid_request_error",
        code: "model_unavailable",
        param: null,
      },
    },
    404,
  );
}

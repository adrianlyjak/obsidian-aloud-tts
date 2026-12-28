import { TTSErrorInfo } from "./tts-model";

export interface SelectOption {
  label: string;
  value: string;
  disabled?: boolean;
}

export interface RetirableModel {
  label: string;
  value: string;
  retiresOn?: string;
  hidden?: boolean;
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
 * Builds dropdown options for curated models with optional retirement dates.
 * - Before cutoff: retiring models show a "(Retiring)" suffix (unless hidden and unselected).
 * - On/after cutoff: retired models are hidden unless currently selected, in which case
 *   a disabled "<label> (Retired)" row is returned so OptionSelect does not append an
 *   enabled fallback row.
 */
export function getVisibleModelOptions<T extends RetirableModel>(
  models: readonly T[],
  selectedValue: string,
  now: number = Date.now(),
): SelectOption[] {
  const options: SelectOption[] = [];
  for (const model of models) {
    const isSelected = model.value === selectedValue;
    if (!model.retiresOn) {
      if (!model.hidden || isSelected) {
        options.push({ label: model.label, value: model.value });
      }
      continue;
    }

    if (isModelRetired(model.retiresOn, now)) {
      if (isSelected) {
        options.push({
          label: `${model.label} (Retired)`,
          value: model.value,
          disabled: true,
        });
      }
    } else if (!model.hidden || isSelected) {
      options.push({
        label: `${model.label} (Retiring)`,
        value: model.value,
      });
    }
  }
  return options;
}

export function createModelRetiredError(
  message: string,
  code: string = "model_retired",
  httpErrorCode: number = 410,
): TTSErrorInfo {
  return new TTSErrorInfo(
    message,
    {
      error: {
        message,
        type: "invalid_request_error",
        code,
        param: null,
      },
    },
    httpErrorCode,
  );
}

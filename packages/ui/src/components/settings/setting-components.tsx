import React from "react";
import { observer } from "mobx-react-lite";
import { ModelProvider, TTSPluginSettingsStore } from "open-tts";
import { OptionSelect } from "./option-select";

// Setting section component for grouping related settings with a heading
export interface SettingSectionProps {
  title?: string;
  children: React.ReactNode;
}

export const SettingSection: React.FC<SettingSectionProps> = ({
  title,
  children,
}) => {
  return (
    <div className="setting-group">
      {title && (
        <div className="setting-item setting-item-heading">
          <div className="setting-item-name">{title}</div>
          <div className="setting-item-control" />
        </div>
      )}
      <div className="setting-items">{children}</div>
    </div>
  );
};

export const SettingNotice: React.FC<{
  name: string;
  message: string;
  isError?: boolean;
}> = ({ name, message, isError = false }) => (
  <div className="setting-item">
    <div className="setting-item-info">
      <div className="setting-item-name">{name}</div>
      <div
        className={`setting-item-description${isError ? " tts-error-text" : ""}`}
      >
        {message}
      </div>
    </div>
  </div>
);

// Common props for all setting components
interface BaseSettingProps {
  name: string;
  description: React.ReactNode;
}

// Option select setting component for dropdowns
export interface OptionSelectSettingProps extends BaseSettingProps {
  store: TTSPluginSettingsStore;
  provider: ModelProvider;
  fieldName: keyof TTSPluginSettingsStore["settings"];
  options: readonly { label: string; value: string; disabled?: boolean }[];
}

export const OptionSelectSetting: React.FC<OptionSelectSettingProps> = observer(
  ({ name, description, store, provider, fieldName, options }) => {
    const onChange = React.useCallback(
      (value: string) => {
        store.updateModelSpecificSettings(provider, {
          [fieldName]: value,
        });
      },
      [store, provider, fieldName],
    );

    return (
      <div className="setting-item">
        <div className="setting-item-info">
          <div className="setting-item-name">{name}</div>
          <div className="setting-item-description">{description}</div>
        </div>
        <div className="setting-item-control">
          <OptionSelect
            options={options}
            value={store.settings[fieldName] as string}
            onChange={onChange}
          />
        </div>
      </div>
    );
  },
);

// Text input setting with optional validation
export interface TextInputSettingProps extends BaseSettingProps {
  store: TTSPluginSettingsStore;
  provider?: ModelProvider;
  fieldName: keyof TTSPluginSettingsStore["settings"];
  placeholder?: string;
  validation?: {
    validate: (value: string) => boolean;
    errorMessage: string;
  };
}

export const TextInputSetting: React.FC<TextInputSettingProps> = observer(
  ({
    name,
    description,
    store,
    provider,
    fieldName,
    placeholder,
    validation,
  }) => {
    const currentValue = store.settings[fieldName] as string;
    const [state, setState] = React.useState({
      raw: currentValue,
      valid: !validation || validation.validate(currentValue),
    });

    React.useEffect(() => {
      if (currentValue !== state.raw) {
        setState({
          raw: currentValue,
          valid: !validation || validation.validate(currentValue),
        });
      }
    }, [currentValue, validation]);

    const onChange: React.ChangeEventHandler<HTMLInputElement> =
      React.useCallback(
        (evt) => {
          const value = evt.target.value;
          const valid = !validation || validation.validate(value);
          setState({ raw: value, valid });

          if (valid || !value) {
            if (provider) {
              store.updateModelSpecificSettings(provider, {
                [fieldName]: value,
              });
            } else {
              store.updateSettings({ [fieldName]: value });
            }
          }
        },
        [store, provider, fieldName, validation],
      );

    return (
      <div className="setting-item">
        <div className="setting-item-info">
          <div className="setting-item-name">{name}</div>
          <div className="setting-item-description">{description}</div>
          {!state.valid && state.raw && validation && (
            <div className="setting-item-description tts-error-text">
              {validation.errorMessage}
            </div>
          )}
        </div>
        <div className="setting-item-control">
          <input
            type="text"
            placeholder={placeholder}
            value={state.raw}
            onChange={onChange}
            className={!state.valid ? "tts-error-input" : ""}
          />
        </div>
      </div>
    );
  },
);

export interface SliderSettingProps extends BaseSettingProps {
  store: TTSPluginSettingsStore;
  provider: ModelProvider;
  fieldName: keyof TTSPluginSettingsStore["settings"];
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  formatValue?: (value: number) => string;
}

export const SliderSetting: React.FC<SliderSettingProps> = observer(
  ({
    name,
    description,
    store,
    provider,
    fieldName,
    min,
    max,
    step = 1,
    defaultValue,
    formatValue,
  }) => {
    const rawValue = store.settings[fieldName];
    const value =
      typeof rawValue === "number" && Number.isFinite(rawValue)
        ? rawValue
        : defaultValue;

    const onChange: React.ChangeEventHandler<HTMLInputElement> =
      React.useCallback(
        (evt) => {
          const nextValue = Number(evt.target.value);

          if (!Number.isFinite(nextValue)) {
            return;
          }

          store.updateModelSpecificSettings(provider, {
            [fieldName]: nextValue,
          });
        },
        [store, provider, fieldName],
      );

    return (
      <div className="setting-item">
        <div className="setting-item-info">
          <div className="setting-item-name">{name}</div>
          <div className="setting-item-description">{description}</div>
        </div>
        <div className="setting-item-control">
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={onChange}
          />
          <span
            style={{
              display: "inline-block",
              minWidth: "4em",
              textAlign: "right",
            }}
          >
            {formatValue ? formatValue(value) : value}
          </span>
        </div>
      </div>
    );
  },
);

// Textarea setting for instructions
export interface TextareaSettingProps extends BaseSettingProps {
  store: TTSPluginSettingsStore;
  provider: ModelProvider;
  fieldName: keyof TTSPluginSettingsStore["settings"];
  placeholder?: string;
  rows?: number;
  disabled?: boolean;
}

export const TextareaSetting: React.FC<TextareaSettingProps> = observer(
  ({
    name,
    description,
    store,
    provider,
    fieldName,
    placeholder,
    rows = 3,
    disabled = false,
  }) => {
    const onChange: React.ChangeEventHandler<HTMLTextAreaElement> =
      React.useCallback(
        (evt) => {
          store.updateModelSpecificSettings(provider, {
            [fieldName]: evt.target.value,
          });
        },
        [store, provider, fieldName],
      );

    const value = disabled ? "" : (store.settings[fieldName] as string);

    return (
      <div className="setting-item tts-settings-block">
        <div className="setting-item-info">
          <div className="setting-item-name">{name}</div>
          <div className="setting-item-description">{description}</div>
        </div>
        <textarea
          value={value}
          disabled={disabled}
          onChange={onChange}
          placeholder={placeholder}
          rows={rows}
          className="tts-settings-textarea"
        />
      </div>
    );
  },
);

// Checkbox setting for boolean values
export interface CheckboxSettingProps extends BaseSettingProps {
  store: TTSPluginSettingsStore;
  provider: ModelProvider;
  fieldName: keyof TTSPluginSettingsStore["settings"];
}

export const CheckboxSetting: React.FC<CheckboxSettingProps> = observer(
  ({ name, description, store, provider, fieldName }) => {
    const onChange: React.ChangeEventHandler<HTMLInputElement> =
      React.useCallback(
        (evt) => {
          store.updateModelSpecificSettings(provider, {
            [fieldName]: evt.target.checked,
          });
        },
        [store, provider, fieldName],
      );

    const checked = Boolean(store.settings[fieldName]);

    return (
      <div className="setting-item mod-toggle">
        <div className="setting-item-info">
          <div className="setting-item-name">{name}</div>
          <div className="setting-item-description">{description}</div>
        </div>
        <div className="setting-item-control">
          <label
            className={`checkbox-container${checked ? " is-enabled" : ""}`}
          >
            <input type="checkbox" checked={checked} onChange={onChange} />
          </label>
        </div>
      </div>
    );
  },
);

import React from "react";
import {
  DEFAULT_GEMINI_MODELS,
  TTSPluginSettingsStore,
  getVisibleModelOptions,
  isModelRetired,
} from "open-tts";
import { observer } from "mobx-react-lite";
import { ApiKeyComponent } from "../api-key-component";
import { OptionSelectSetting, TextareaSetting } from "../setting-components";

export function GeminiSettings({ store }: { store: TTSPluginSettingsStore }) {
  return (
    <>
      <GeminiApiKeyComponent store={store} />
      <GeminiModelComponent store={store} />
      <GeminiVoiceComponent store={store} />
      <GeminiTTSInstructionsComponent store={store} />
    </>
  );
}

const GeminiApiKeyComponent: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  return (
    <ApiKeyComponent
      store={store}
      provider="gemini"
      fieldName="gemini_apiKey"
      displayName="Gemini API key"
      helpUrl="https://aistudio.google.com/apikey"
      showValidation={true}
    />
  );
});

const GeminiModelComponent: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  const now = Date.now();
  const selectedValue = store.settings.gemini_ttsModel;
  const selectedModel = DEFAULT_GEMINI_MODELS.find(
    ({ value }) => value === selectedValue,
  );
  const isRetired = isModelRetired(selectedModel?.retiresOn, now);
  const isRetiring = Boolean(selectedModel?.retiresOn) && !isRetired;
  const replacementModel = selectedModel?.replacement
    ? DEFAULT_GEMINI_MODELS.find(
        ({ value }) => value === selectedModel.replacement,
      )
    : undefined;
  const replacementName =
    replacementModel?.label ??
    selectedModel?.replacement ??
    "Gemini 3.8 Flash-Lite Text-to-Speech";

  let description = "The Gemini TTS model to use.";
  if (isRetired) {
    description = `This model has been retired by Google. Switch to ${replacementName}.`;
  } else if (isRetiring) {
    description = `This model is being retired by Google. Switch to ${replacementName}.`;
  }

  return (
    <OptionSelectSetting
      name="Model"
      description={description}
      store={store}
      provider="gemini"
      fieldName="gemini_ttsModel"
      options={getVisibleModelOptions(
        DEFAULT_GEMINI_MODELS,
        selectedValue,
        now,
      )}
    />
  );
});

const GeminiVoiceComponent: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  const DEFAULT_GEMINI_VOICES = [
    {
      label: "Zephyr — Bright",
      value: "Zephyr",
    },
    {
      label: "Puck — Upbeat",
      value: "Puck",
    },
    {
      label: "Charon — Informative",
      value: "Charon",
    },
    {
      label: "Kore — Firm",
      value: "Kore",
    },
    {
      label: "Fenrir — Excitable",
      value: "Fenrir",
    },
    {
      label: "Leda — Youthful",
      value: "Leda",
    },
    {
      label: "Orus — Firm",
      value: "Orus",
    },
    {
      label: "Aoede — Breezy",
      value: "Aoede",
    },
    {
      label: "Callirrhoe — Easy-going",
      value: "Callirrhoe",
    },
    {
      label: "Autonoe — Bright",
      value: "Autonoe",
    },
    {
      label: "Enceladus — Breathy",
      value: "Enceladus",
    },
    {
      label: "Iapetus — Clear",
      value: "Iapetus",
    },
    {
      label: "Umbriel — Easy-going",
      value: "Umbriel",
    },
    {
      label: "Algieba — Smooth",
      value: "Algieba",
    },
    {
      label: "Despina — Smooth",
      value: "Despina",
    },
    {
      label: "Erinome — Clear",
      value: "Erinome",
    },
  ] as const;

  return (
    <OptionSelectSetting
      name="Voice"
      description="The voice option to use."
      store={store}
      provider="gemini"
      fieldName="gemini_ttsVoice"
      options={DEFAULT_GEMINI_VOICES}
    />
  );
});

const GeminiTTSInstructionsComponent: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  return (
    <TextareaSetting
      name="Voice Instructions"
      description="Optional instructions to customize the tone and style of the voice."
      store={store}
      provider="gemini"
      fieldName="gemini_ttsInstructions"
      placeholder="Example: Speak in a whisper"
      rows={3}
    />
  );
});

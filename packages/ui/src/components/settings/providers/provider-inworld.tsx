import { observer } from "mobx-react-lite";
import React from "react";
import { TTSPluginSettingsStore } from "open-tts";
import { ApiKeyComponent } from "../api-key-component";
import { OptionSelectSetting, SettingNotice } from "../setting-components";
import {
  DEFAULT_INWORLD_MODELS,
  listInworldVoices,
  InworldVoice,
} from "open-tts";

export const InworldSettings = observer(
  ({ store }: { store: TTSPluginSettingsStore }) => {
    return (
      <>
        <ApiKeyComponent
          store={store}
          provider="inworld"
          fieldName="inworld_apiKey"
          displayName="Inworld API key"
          helpText={<>Your Inworld API key (Basic Auth base64).</>}
          showValidation={true}
        />
        <InworldModelComponent store={store} />
        <InworldVoiceComponent store={store} />
      </>
    );
  },
);

const InworldModelComponent: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  return (
    <OptionSelectSetting
      name="Model"
      description="The Inworld TTS model to use."
      store={store}
      provider="inworld"
      fieldName="inworld_modelId"
      options={DEFAULT_INWORLD_MODELS}
    />
  );
});

const InworldVoiceComponent: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  const [voices, setVoices] = React.useState<InworldVoice[]>([]);
  const [error, setError] = React.useState<string | null>(null);

  const apiKey = store.settings.inworld_apiKey;

  React.useEffect(() => {
    if (!apiKey) {
      setVoices([]);
      setError(null);
      return;
    }

    const fetchVoices = async () => {
      setError(null);
      try {
        const fetchedVoices = await listInworldVoices(store.settings);
        setVoices(fetchedVoices);

        // Set default voice if none selected or current selection not in list (and list not empty)
        const currentVoiceId = store.settings.inworld_voiceId;
        const currentVoiceExists = fetchedVoices.some(
          (v) => v.voiceId === currentVoiceId,
        );

        if (!currentVoiceExists && fetchedVoices.length > 0) {
          await store.updateModelSpecificSettings("inworld", {
            inworld_voiceId: fetchedVoices[0].voiceId,
          });
        }
      } catch (err) {
        console.error("Failed to fetch Inworld voices:", err);
        setError("Failed to load voices. Please check your API key.");
        setVoices([]);
      }
    };

    void fetchVoices();
  }, [apiKey, store.settings]); // Depend on settings object for latest config

  const voiceOptions = voices.map((voice) => ({
    label: `${voice.displayName}`,
    value: voice.voiceId,
  }));

  if (error) {
    return <SettingNotice name="Voice" message={error} isError />;
  }

  if (!apiKey) {
    return (
      <SettingNotice
        name="Voice"
        message="Enter your API key to load available voices."
      />
    );
  }

  return (
    <OptionSelectSetting
      name="Voice"
      description="The Inworld voice to use."
      store={store}
      provider="inworld"
      fieldName="inworld_voiceId"
      options={voiceOptions}
    />
  );
});

import { observer } from "mobx-react-lite";
import * as React from "react";
import { AudioStore } from "open-tts";
import {
  AudioExportDestination,
  ModelProvider,
  PlayerViewMode,
  TTSPluginSettingsStore,
  WordHighlightAnimation,
  audioExportDestinations,
  isAudioExportDestination,
  isPlayerViewMode,
  modelProviders,
  playViewModes,
  wordHighlightAnimations,
} from "open-tts";
import { IconButton, Spinner } from "./IconButton";
import { Play, Pause } from "lucide-react";
import { TTSErrorInfoDetails, TTSErrorInfoView } from "./PlayerView";
import { OptionSelect } from "./settings/option-select";
import { SettingSection } from "./settings/setting-components";
import { AzureSettings } from "./settings/providers/provider-azure";
import { ElevenLabsSettings } from "./settings/providers/provider-elevenlabs";
import { GeminiSettings } from "./settings/providers/provider-gemini";
import { HumeSettings } from "./settings/providers/provider-hume";
import { OpenAISettings } from "./settings/providers/provider-openai";
import { OpenAICompatibleSettings } from "./settings/providers/provider-openai-like";
import { MinimaxSettings } from "./settings/providers/provider-minimax";
import { InworldSettings } from "./settings/providers/provider-inworld";
import { PollySettings } from "./settings/providers/provider-polly";
import { FishSettings } from "./settings/providers/provider-fish";
import { KokoroSettings } from "./settings/providers/provider-kokoro";

const providerSettingsViews: Record<
  ModelProvider,
  React.FC<{ store: TTSPluginSettingsStore }>
> = {
  azure: AzureSettings,
  elevenlabs: ElevenLabsSettings,
  gemini: GeminiSettings,
  hume: HumeSettings,
  inworld: InworldSettings,
  kokoro: KokoroSettings,
  minimax: MinimaxSettings,
  fish: FishSettings,
  openai: OpenAISettings,
  openaicompat: OpenAICompatibleSettings,
  polly: PollySettings,
};

export const TTSSettingsTabComponent: React.FC<{
  store: TTSPluginSettingsStore;
  player: AudioStore;
}> = observer(({ store, player }) => {
  const [isActive, setActive] = React.useState(false);
  React.useEffect(() => {
    void store.migrateSettings();
  }, [store]);
  const ProviderSettings = providerSettingsViews[store.settings.modelProvider];
  return (
    <>
      <ErrorInfoView player={player} />
      <SettingSection>
        <TestVoiceComponent
          store={store}
          player={player}
          isActive={isActive}
          setActive={setActive}
        />
      </SettingSection>

      <SettingSection
        title="Model Provider"
        control={<ModelSwitcher store={store} />}
      >
        <ProviderSettings store={store} />
      </SettingSection>

      <SettingSection title="User Interface">
        <PlayerDisplayMode store={store} />
        <EditorActionButtonToggle store={store} />
      </SettingSection>

      <SettingSection title="Playback Highlighting">
        <HighlightSettings store={store} />
      </SettingSection>

      <SettingSection title="Storage">
        <CacheDuration store={store} player={player} />
        <AudioFolderComponent store={store} />
        <AudioExportDestinationComponent store={store} />
      </SettingSection>

      <SettingSection title="Audio">
        <AudioOptions store={store} />
      </SettingSection>
    </>
  );
});

const AudioOptions: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  return (
    <div className="setting-item">
      <div className="setting-item-info">
        <div className="setting-item-name">Text Chunking</div>
        <div className="setting-item-description">
          Split text into sentences or paragraphs for playback.
        </div>
      </div>
      <div className="setting-item-control">
        <select
          value={store.settings.chunkType}
          onChange={(e) =>
            store.updateSettings({
              chunkType: e.target.value as "sentence" | "paragraph",
            })
          }
        >
          <option value="sentence">Sentence</option>
          <option value="paragraph">Paragraph</option>
        </select>
      </div>
    </div>
  );
});

const ErrorInfoView: React.FC<{
  player: AudioStore;
}> = observer(({ player }) => {
  return (
    <div className="tts-settings-error-container">
      {player.activeText?.error && (
        <details>
          <summary>
            <div className="tts-settings-error-summary">
              <span className="setting-item-description">
                Most Recent Error Details
              </span>
              <TTSErrorInfoView error={player.activeText.error} />
            </div>
          </summary>
          <TTSErrorInfoDetails error={player.activeText.error} />
        </details>
      )}
    </div>
  );
});

const labels: Record<ModelProvider, string> = {
  openai: "OpenAI",
  openaicompat: "OpenAI Compatible (Advanced)",
  azure: "Azure Speech Services",
  elevenlabs: "ElevenLabs",
  gemini: "Google Gemini",
  hume: "Hume",
  minimax: "MiniMax",
  fish: "Fish Audio",
  inworld: "Inworld",
  polly: "AWS Polly",
  kokoro: "Kokoro (Self-Hosted)",
};

const ModelSwitcher: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  return (
    <OptionSelect
      options={modelProviders.map((v) => ({ label: labels[v], value: v }))}
      value={store.settings.modelProvider}
      onChange={(v) =>
        store.updateModelSpecificSettings(v as ModelProvider, {})
      }
    />
  );
});

function humanFileSize(size: number) {
  const i = size == 0 ? 0 : Math.floor(Math.log(size) / Math.log(1024));
  return (
    +(size / Math.pow(1024, i)).toFixed(2) * 1 +
    " " +
    ["B", "kB", "MB", "GB", "TB"][i]
  );
}

function describeMode(mode: PlayerViewMode): string {
  switch (mode) {
    case "always":
      return "Always show";
    case "always-mobile":
      return "Always show on tablet";
    case "playing":
      return "Only while playing";
    case "never":
      return "Never show";
  }
}

const PlayerDisplayMode: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  return (
    <div className="setting-item">
      <div className="setting-item-info">
        <div className="setting-item-name">Show Player Toolbar</div>
        <div className="setting-item-description">
          Show the player toolbar under these conditions.
          <br />
          <i>
            Note: Does not apply to mobile, which has a dedicated drawer menu.
          </i>
        </div>
      </div>
      <div className="setting-item-control">
        <select
          value={store.settings.showPlayerView}
          onChange={(e) => {
            const value = e.target.value;
            if (isPlayerViewMode(value)) {
              store.updateSettings({ showPlayerView: value });
            } else {
              console.error("invalid player view mode", value);
            }
          }}
        >
          {playViewModes.map((mode) => (
            <option key={mode} value={mode}>
              {describeMode(mode)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
});

const animationLabels: Record<WordHighlightAnimation, string> = {
  sweep: "Sweep",
  pop: "Pop",
  glow: "Glow",
  underline: "Underline",
  none: "None",
};

const HighlightSettings: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  const { settings } = store;
  return (
    <>
      <div className="setting-item">
        <div className="setting-item-info">
          <div className="setting-item-name">Highlight Spoken Word</div>
          <div className="setting-item-description">
            Highlight each word as it is spoken. ElevenLabs uses exact word
            timings; other providers use an estimate.
          </div>
        </div>
        <div className="setting-item-control">
          <div
            className={`checkbox-container${settings.highlightWords ? " is-enabled" : ""}`}
            onClick={() =>
              store.updateSettings({ highlightWords: !settings.highlightWords })
            }
          >
            <input type="checkbox" tabIndex={0} />
          </div>
        </div>
      </div>
      <ColorSetting
        name="Word Color"
        description="The color of the word currently being spoken."
        value={settings.highlightWordColor}
        fallback="#a855f7"
        onChange={(highlightWordColor) =>
          store.updateSettings({ highlightWordColor })
        }
      />
      <ColorSetting
        name="Sentence Color"
        description="The color of the sentence currently being spoken. The rest of the selection uses a lighter shade."
        value={settings.highlightSentenceColor}
        fallback="#800080"
        onChange={(highlightSentenceColor) =>
          store.updateSettings({ highlightSentenceColor })
        }
      />
      <div className="setting-item">
        <div className="setting-item-info">
          <div className="setting-item-name">Word Animation</div>
          <div className="setting-item-description">
            How the highlight moves onto each new word.
          </div>
        </div>
        <div className="setting-item-control">
          <OptionSelect
            options={wordHighlightAnimations.map((value) => ({
              label: animationLabels[value],
              value,
            }))}
            value={settings.highlightWordAnimation}
            onChange={(value) =>
              store.updateSettings({
                highlightWordAnimation: value as WordHighlightAnimation,
              })
            }
          />
        </div>
      </div>
    </>
  );
});

const ColorSetting: React.FC<{
  name: string;
  description: string;
  value: string;
  fallback: string;
  onChange: (value: string) => void;
}> = ({ name, description, value, fallback, onChange }) => {
  return (
    <div className="setting-item">
      <div className="setting-item-info">
        <div className="setting-item-name">{name}</div>
        <div className="setting-item-description">{description}</div>
      </div>
      <div className="setting-item-control">
        {value && <button onClick={() => onChange("")}>Reset to theme</button>}
        <input
          type="color"
          aria-label={name}
          value={value || fallback}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );
};

const EditorActionButtonToggle: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  return (
    <div className="setting-item">
      <div className="setting-item-info">
        <div className="setting-item-name">Show Editor Action Button</div>
        <div className="setting-item-description">
          Show the Aloud play button in the editor header actions.
        </div>
      </div>
      <div className="setting-item-control">
        <div
          className={`checkbox-container${store.settings.showEditorActionButton ? " is-enabled" : ""}`}
          onClick={() =>
            store.updateSettings({
              showEditorActionButton: !store.settings.showEditorActionButton,
            })
          }
        >
          <input type="checkbox" tabIndex={0} />
        </div>
      </div>
    </div>
  );
});

const CacheDuration: React.FC<{
  store: TTSPluginSettingsStore;
  player: AudioStore;
}> = observer(({ store, player }) => {
  const onChange: React.ChangeEventHandler<HTMLInputElement> =
    React.useCallback((v: React.ChangeEvent<HTMLInputElement>) => {
      store.updateSettings({
        cacheDurationMillis: +v.target.value * 1000 * 60 * 60,
      });
    }, []);
  const [cacheSize, setCacheSize] = React.useState<{
    loading: boolean;
    size: number;
  }>({ loading: true, size: 0 });
  const setLoading = React.useCallback(() => {
    setCacheSize({ loading: true, size: 0 });
  }, []);
  React.useEffect(() => {
    if (cacheSize.loading) {
      player
        .getStorageSize()
        .then((size) => {
          setCacheSize({ loading: false, size });
        })
        .catch((e) => {
          console.error("error getting cache size", e);
          setCacheSize({ loading: false, size: 0 });
        });
    }
  }, [cacheSize.loading]);

  const [isConfirming, setIsConfirming] = React.useState(false);
  const confirmClear = React.useCallback(() => {
    setIsConfirming(false);
  }, []);
  const confirm = React.useCallback(() => {
    setIsConfirming(true);
  }, []);
  const clearStorage = React.useCallback(() => {
    confirmClear();
    player.clearStorage().then(() => {
      setCacheSize({ loading: false, size: 0 });
    });
  }, []);

  const setCacheType: React.ChangeEventHandler<HTMLSelectElement> =
    React.useCallback((event) => {
      store.updateSettings({
        cacheType: event.target.value as "local" | "vault",
      });
      setCacheSize({ loading: true, size: 0 });
    }, []);
  return (
    <>
      <div className="setting-item">
        <div className="setting-item-info">
          <div className="setting-item-name">Cache Type</div>
          <div className="setting-item-description">
            Local device based cache (recommended), or a vault based cache in a
            folder that is shared across devices.
            <br />
            Device local cache is recommended to avoid sync overhead. Vault
            based cache is stored in a <code>.tts</code> folder in your vault.
          </div>
        </div>
        <div className="setting-item-control">
          <select
            className="dropdown"
            value={store.settings.cacheType}
            onChange={setCacheType}
          >
            <option value="local">Local</option>
            <option value="vault">Vault</option>
          </select>
        </div>
      </div>
      <div className="setting-item">
        <div className="setting-item-info">
          <div className="setting-item-name">Cache Duration</div>
          <div className="setting-item-description">
            Cache duration in hours before deleting cached audio files to save
            space.
          </div>
        </div>
        <div className="setting-item-control">
          <input
            type="number"
            value={Math.round(
              store.settings.cacheDurationMillis / 1000 / 60 / 60,
            )}
            onChange={onChange}
          />
          <span
            style={{ minWidth: "40px" }}
            className="setting-item-description"
          >
            hours
          </span>
        </div>
      </div>
      {/* And a line that shows the current cache usage  as well as a button to clear it */}
      <div className="setting-item">
        <div className="setting-item-info">
          <div className="setting-item-name">Cache Disk Usage</div>
          <div className="setting-item-description">
            {cacheSize.loading ? <Spinner /> : humanFileSize(cacheSize.size)}
          </div>
        </div>
        <div className="setting-item-control">
          {isConfirming ? (
            <>
              <button onClick={confirmClear}>Cancel</button>
              <button
                style={{ backgroundColor: "var(--background-modifier-error)" }}
                onClick={clearStorage}
              >
                Delete
              </button>
            </>
          ) : (
            <>
              <IconButton
                tooltip="Reload"
                icon="rotate-cw"
                onClick={setLoading}
              />
              <IconButton
                tooltip="Clear cache"
                icon="trash"
                onClick={confirm}
              />
            </>
          )}
        </div>
      </div>
    </>
  );
});

function describeExportDestination(d: AudioExportDestination): string {
  switch (d) {
    case "vault":
      return "Save to vault folder";
    case "download":
      return "Save to system download folder";
    case "prompt":
      return "Ask each time";
  }
}

const AudioExportDestinationComponent: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  return (
    <div className="setting-item">
      <div className="setting-item-info">
        <div className="setting-item-name">Document Audio Destination</div>
        <div className="setting-item-description">
          Where to save audio generated from the "Save document as audio"
          toolbar action.
        </div>
      </div>
      <div className="setting-item-control">
        <select
          value={store.settings.audioExportDestination}
          onChange={(e) => {
            const value = e.target.value;
            if (isAudioExportDestination(value)) {
              store.updateSettings({ audioExportDestination: value });
            } else {
              console.error("invalid audio export destination", value);
            }
          }}
        >
          {audioExportDestinations.map((d) => (
            <option key={d} value={d}>
              {describeExportDestination(d)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
});

const AudioFolderComponent: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  function cleanFolderName(folder: string) {
    return folder.replace(/\/$/g, "");
  }
  const [state, setState] = React.useState({
    clean: cleanFolderName(store.settings.audioFolder),
    external: store.settings.audioFolder,
    raw: store.settings.audioFolder,
  });
  React.useEffect(() => {
    if (state.external !== state.clean) {
      setState({
        clean: cleanFolderName(store.settings.audioFolder),
        external: store.settings.audioFolder,
        raw: store.settings.audioFolder,
      });
    }
  }, [store.settings.audioFolder]);
  const onChange: React.ChangeEventHandler<HTMLInputElement> =
    React.useCallback(
      (v: React.ChangeEvent<HTMLInputElement>) => {
        const clean = cleanFolderName(v.target.value).trim();
        store.updateSettings({ audioFolder: clean });
        setState({
          clean,
          external: state.external,
          raw: v.target.value,
        });
      },
      [JSON.stringify(state)],
    );

  return (
    <div className="setting-item">
      <div className="setting-item-info">
        <div className="setting-item-name">Audio Folder</div>
        <div className="setting-item-description">
          The folder where exported audio files will be saved.
        </div>
      </div>
      <div className="setting-item-control">
        <input type="text" value={state.raw} onChange={onChange} />
      </div>
    </div>
  );
});

const TestVoiceComponent: React.FC<{
  store: TTSPluginSettingsStore;
  player: AudioStore;
  isActive: boolean;
  setActive: React.Dispatch<React.SetStateAction<boolean>>;
}> = observer(({ store, player, isActive, setActive }) => {
  const isPlaying = player.activeText?.isPlaying && isActive;
  const isLoading = player.activeText?.isLoading;

  const [testText, setTestText] = React.useState(
    "When the sunlight strikes raindrops in the air, they act as a prism and form a rainbow. The rainbow is a division of white light into many beautiful colors. These take the shape of a long round arch, with its path high above, and its two ends apparently beyond the horizon. There is , according to legend, a boiling pot of gold at one end. People look, but no one ever finds it.",
  );

  const playSample = React.useCallback(() => {
    if (!isPlaying) {
      const text = testText;
      if (!text.trim()) {
        return;
      }
      const filename = "sample";
      player.startPlayer({
        text,
        filename,
        start: 0,
        end: text.length,
      });
      if (!isActive) {
        setActive(true);
      }
    } else {
      player.activeText?.pause();
    }
  }, [testText, isPlaying, isActive, player, setActive]);

  const onTextChange: React.ChangeEventHandler<HTMLTextAreaElement> =
    React.useCallback((e) => {
      setTestText(e.target.value);
    }, []);

  const canPlay = !!testText.trim();

  return (
    <>
      <div className="setting-item">
        <div className="setting-item-info">
          <div className="setting-item-name">Test Voice</div>
          <div className="setting-item-description">
            Test the voice with a custom phrase to see how it sounds.
          </div>
        </div>
        <div className="setting-item-control">
          <button
            onClick={playSample}
            disabled={!canPlay && !isPlaying}
            className="mod-cta"
          >
            {isLoading ? (
              <Spinner style={{ marginRight: "0.5em" }} delay={250} />
            ) : (
              <span style={{ marginRight: "0.5em" }}>
                {isPlaying ? <Pause size={16} /> : <Play size={16} />}
              </span>
            )}
            {isPlaying ? "Stop" : "Play"}
          </button>
        </div>
      </div>
      <div>
        <textarea
          className="tts-settings-textarea tts-test-voice-textarea"
          rows={3}
          value={testText}
          onChange={onTextChange}
          placeholder="Enter text to test..."
        />
      </div>
    </>
  );
});

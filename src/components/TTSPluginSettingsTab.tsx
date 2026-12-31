import {
  App,
  Plugin,
  PluginSettingTab,
  Setting,
  SettingDefinitionItem,
} from "obsidian";
import * as React from "react";
import { Root, createRoot } from "react-dom/client";
import {
  AudioStore,
  ModelProvider,
  TTSPluginSettings,
  TTSPluginSettingsStore,
  isAudioExportDestination,
  isPlayerViewMode,
} from "open-tts";
import {
  PROVIDER_LABELS,
  TTSCacheDiskUsage,
  TTSErrorBanner,
  TTSProviderSettings,
  TTSSettingsTabComponent,
  TTSTestVoice,
} from "open-tts/ui";
import { ObsidianTooltipProvider } from "../util/ObsidianTooltipService";

const HOUR_MS = 1000 * 60 * 60;

export class TTSSettingTab extends PluginSettingTab {
  settings: TTSPluginSettingsStore;
  mainPlayer: AudioStore;
  miniPlayer: AudioStore;
  wasPlaying: boolean = false;
  containerRoot: Root | null = null;

  constructor(
    app: App,
    plugin: Plugin,
    settings: TTSPluginSettingsStore,
    player: AudioStore,
  ) {
    super(app, plugin);
    this.settings = settings;
    this.mainPlayer = player;
  }

  private mountReact(
    setting: Setting,
    element: React.ReactElement,
  ): () => void {
    const el = setting.settingEl;
    el.empty();
    el.removeClass("setting-item");
    el.addClass("tts-settings-mount");
    const root = createRoot(el);
    root.render(<ObsidianTooltipProvider>{element}</ObsidianTooltipProvider>);
    return () => {
      root.unmount();
    };
  }

  getControlValue(key: string): unknown {
    const current = this.settings.settings;
    if (key === "cacheDurationHours") {
      return Math.round(current.cacheDurationMillis / HOUR_MS);
    }
    return current[key as keyof TTSPluginSettings];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    switch (key) {
      case "modelProvider":
        if (typeof value === "string") {
          await this.settings.updateModelSpecificSettings(
            value as ModelProvider,
            {},
          );
        }
        break;
      case "showPlayerView":
        if (isPlayerViewMode(value)) {
          await this.settings.updateSettings({ showPlayerView: value });
        }
        break;
      case "showEditorActionButton":
        if (typeof value === "boolean") {
          await this.settings.updateSettings({
            showEditorActionButton: value,
          });
        }
        break;
      case "cacheType":
        if (value === "local" || value === "vault") {
          await this.settings.updateSettings({ cacheType: value });
        }
        break;
      case "cacheDurationHours": {
        const hours = Number(value);
        if (Number.isFinite(hours) && hours >= 0) {
          await this.settings.updateSettings({
            cacheDurationMillis: hours * HOUR_MS,
          });
        }
        break;
      }
      case "audioFolder":
        if (typeof value === "string") {
          await this.settings.updateSettings({
            audioFolder: value.trim().replace(/\/+$/, ""),
          });
        }
        break;
      case "audioExportDestination":
        if (isAudioExportDestination(value)) {
          await this.settings.updateSettings({
            audioExportDestination: value,
          });
        }
        break;
      case "chunkType":
        if (value === "sentence" || value === "paragraph") {
          await this.settings.updateSettings({ chunkType: value });
        }
        break;
      case "commentHandling":
        if (value === "read" || value === "skip") {
          await this.settings.updateSettings({ commentHandling: value });
        }
        break;
    }
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const providerAliases = Object.values(PROVIDER_LABELS);

    return [
      {
        type: "group",
        id: "test-voice",
        items: [
          {
            id: "test-voice-player",
            name: "Test voice",
            desc: "Test the voice with a custom phrase to see how it sounds.",
            aliases: ["sample", "preview voice"],
            render: (setting) => {
              this.wasPlaying = this.mainPlayer.activeText?.isPlaying || false;
              return this.mountReact(
                setting,
                <>
                  <TTSErrorBanner player={this.mainPlayer} />
                  <TTSTestVoice player={this.mainPlayer} />
                </>,
              );
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Model provider",
        items: [
          {
            name: "Provider",
            desc: "The text-to-speech service to use.",
            aliases: providerAliases,
            control: {
              type: "dropdown",
              key: "modelProvider",
              options: { ...PROVIDER_LABELS },
            },
          },
          {
            id: "provider-settings",
            name: "Provider settings",
            desc: "API key, voice, model, and provider options.",
            aliases: [
              "API key",
              "voice",
              "model",
              "instructions",
              "endpoint",
              ...providerAliases,
            ],
            render: (setting) =>
              this.mountReact(
                setting,
                <TTSProviderSettings store={this.settings} />,
              ),
          },
        ],
      },
      {
        type: "group",
        heading: "User interface",
        items: [
          {
            name: "Show player toolbar",
            desc: "Show the player toolbar under these conditions. Does not apply to mobile, which has a dedicated drawer menu.",
            control: {
              type: "dropdown",
              key: "showPlayerView",
              options: {
                always: "Always show",
                "always-mobile": "Always show on tablet",
                playing: "Only while playing",
                never: "Never show",
              },
            },
          },
          {
            name: "Show editor action button",
            desc: "Show the Aloud play button in the editor header actions.",
            control: {
              type: "toggle",
              key: "showEditorActionButton",
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Storage",
        items: [
          {
            name: "Cache type",
            desc: "Local device cache avoids sync overhead. Vault cache is stored in a .tts folder shared across devices.",
            control: {
              type: "dropdown",
              key: "cacheType",
              options: {
                local: "Local",
                vault: "Vault",
              },
            },
          },
          {
            name: "Cache duration",
            desc: "Cache duration in hours before deleting cached audio files to save space.",
            control: {
              type: "number",
              key: "cacheDurationHours",
              min: 0,
              step: 1,
            },
          },
          {
            id: "cache-disk-usage",
            name: "Cache disk usage",
            desc: "View audio cache size or clear cached audio files.",
            aliases: ["clear cache", "delete cache", "storage"],
            render: (setting) =>
              this.mountReact(
                setting,
                <TTSCacheDiskUsage
                  store={this.settings}
                  player={this.mainPlayer}
                />,
              ),
          },
          {
            name: "Audio folder",
            desc: "The folder where exported audio files will be saved.",
            control: {
              type: "text",
              key: "audioFolder",
              placeholder: "aloud",
            },
          },
          {
            name: "Document audio destination",
            desc: 'Where to save audio generated from the "Save document as audio" toolbar action.',
            control: {
              type: "dropdown",
              key: "audioExportDestination",
              options: {
                vault: "Save to vault folder",
                download: "Save to system download folder",
                prompt: "Ask each time",
              },
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Audio",
        items: [
          {
            name: "Text chunking",
            desc: "Split text into sentences or paragraphs for playback.",
            control: {
              type: "dropdown",
              key: "chunkType",
              options: {
                sentence: "Sentence",
                paragraph: "Paragraph",
              },
            },
          },
          {
            name: "Comments",
            desc: 'Read %% comments %% aloud with a "comment:" prefix, or skip them as reading view does.',
            aliases: ["obsidian comments", "skip comments"],
            control: {
              type: "dropdown",
              key: "commentHandling",
              options: {
                read: "Read aloud",
                skip: "Skip",
              },
            },
          },
        ],
      },
    ];
  }

  display(): void {
    this.wasPlaying = this.mainPlayer.activeText?.isPlaying || false;
    const containerEl = this.containerEl;
    containerEl.empty();
    this.containerRoot = createRoot(containerEl);
    this.containerRoot.render(
      <ObsidianTooltipProvider>
        <TTSSettingsTabComponent
          store={this.settings}
          player={this.mainPlayer}
        />
      </ObsidianTooltipProvider>,
    );
  }

  hide(): void {
    super.hide();
    this.containerRoot?.unmount();
    this.containerRoot = null;
    if (this.wasPlaying) {
      this.wasPlaying = false;
      this.mainPlayer.activeText?.play();
    }
  }
}

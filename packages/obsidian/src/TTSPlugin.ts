import { TTSCodeMirror } from "./TTSCodemirror";
import { obsidianSecretStore } from "./util/keychain";
import { createPlayerSynchronizer } from "@open-tts/ui";

import { MarkdownView, Notice, Plugin, addIcon } from "obsidian";
import { REGISTRY } from "open-tts";
import { TTSSettingTab } from "./components/TTSPluginSettingsTab";
import { AudioSink } from "open-tts";
import { MediaSessionControls, WebAudioSink } from "open-tts/browser";
import { AudioStore, loadAudioStore } from "open-tts";
import { AudioSystem, createAudioSystem } from "open-tts";
import { ChunkLoader } from "open-tts";
import { createTTSActions } from "open-tts";
import {
  MARKETING_NAME,
  MissingSecret,
  ModelProvider,
  TTSPluginSettings,
  TTSPluginSettingsStore,
  formatMissingSecretMessage,
  pluginSettingsStore,
} from "open-tts";
import { ObsidianBridge, ObsidianBridgeImpl } from "./ObsidianBridge";
import { configurableAudioCache } from "./ObsidianPlayer";
import {
  AudioTextContext,
  TTSErrorInfo,
  TTSModel,
  TTSModelOptions,
} from "open-tts";
import { TTSEditorAction } from "./TTSEditorAction";
import { DetachedPlayerHost } from "./components/DetachedPlayer";
import { MobilePlaybackButtonHost } from "./components/MobilePlaybackButton";

// standard lucide.dev icon, but for some reason not working as a ribbon icon without registering it
// https://lucide.dev/icons/audio-lines
addIcon(
  "audio-lines",
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-audio-lines"><path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/></svg>',
);

export default class TTSPlugin extends Plugin {
  settings: TTSPluginSettingsStore;

  system: AudioSystem;
  bridge: ObsidianBridge;
  cache: { destroy: () => void } | undefined;
  editorAction: TTSEditorAction | undefined;
  mobilePlaybackButton: MobilePlaybackButtonHost | undefined;
  detachedPlayerHost: DetachedPlayerHost | undefined;
  mediaSession: MediaSessionControls | undefined;
  private _playerSyncDisposer: (() => void) | undefined;
  private _lastMissingSecretNotice: { name: string; at: number } | undefined;

  get player(): AudioStore {
    return this.system.audioStore;
  }

  get audio(): AudioSink {
    return this.system.audioSink;
  }

  async onload() {
    await this.loadSettings();

    // add right click menu to play selection
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor, view) => {
        menu.addItem((item) => {
          item
            .setTitle(`${MARKETING_NAME}: Play selection`)
            .setIcon("play")
            .onClick(async () => {
              await this.bridge.triggerSelection(view.file, editor, {
                extendShort: true,
              });
            });
        });
        menu.addItem((item) => {
          item
            .setTitle(`${MARKETING_NAME}: Paste text to audio`)
            .setIcon("clipboard")
            .onClick(async () => {
              const text = await navigator.clipboard.readText();
              this.bridge.exportAudio(text, true);
            });
        });
        menu.addItem((item) => {
          item
            .setTitle(`${MARKETING_NAME}: Export selection to audio`)
            .setIcon("file-audio")
            .onClick(async () => {
              const text = editor.getSelection();
              this.bridge.exportAudio(text, false);
            });
        });
      }),
    );

    // Also add a command that can perform the same play selection.
    // This will always initiate new audio.
    this.addCommand({
      id: "play-selection",
      name: "Play selection",
      checkCallback: (checking) => {
        if (checking) {
          return true;
        }
        this.bridge.playSelection();
      },
    });
    this.addCommand({
      id: "save-document-audio",
      name: "Save document as audio",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        const busy = !!this.player.exportProgress;
        if (checking) {
          return !!view && !busy;
        }
        this.bridge.saveDocumentAudio().catch((ex) => {
          console.error("Couldn't save document audio!", ex);
        });
      },
    });
    this.addCommand({
      id: "play-clipboard",
      name: "Play from clipboard",
      checkCallback: (checking) => {
        if (checking) {
          return true;
        }
        void this.bridge.playClipboard();
      },
    });

    // Editor action button - always present, behavior differs by platform
    this.editorAction = new TTSEditorAction(
      this,
      this.player,
      this.settings,
      this.bridge,
    );
    this.editorAction.register();
    this.mobilePlaybackButton = new MobilePlaybackButtonHost(
      this.player,
      this.audio,
      this.bridge,
      () => this.editorAction?.openMenu(),
    );
    // media keys and the system media controls
    if ("mediaSession" in navigator) {
      this.mediaSession = new MediaSessionControls(
        navigator.mediaSession,
        this.player,
        createTTSActions(this.player, this.settings, this.bridge),
      );
    }
    this.detachedPlayerHost = new DetachedPlayerHost(
      this.addStatusBarItem(),
      this.player,
      this.settings,
      this.audio,
      this.bridge,
    );

    // this pause/resumes the current audio, or initiates a new audio if nothing is playing
    // or the paused audio is from another note than the focused one
    this.addCommand({
      id: "play-pause",
      name: "Play/pause",
      checkCallback: (checking) => {
        if (checking) {
          return true;
        }
        createTTSActions(this.player, this.settings, this.bridge).playPause({
          followFocus: true,
        });
      },
    });

    this.addCommand({
      id: "increase-playback-speed",
      name: "Increase playback speed",
      checkCallback: (checking) => {
        if (checking) {
          return this.settings.settings.playbackSpeed < 2.5;
        }
        this.settings.setSpeed(this.settings.settings.playbackSpeed + 0.1);
      },
    });

    this.addCommand({
      id: "decrease-playback-speed",
      name: "Decrease playback speed",
      checkCallback: (checking) => {
        if (checking) {
          return this.settings.settings.playbackSpeed > 0.5;
        }
        this.settings.setSpeed(this.settings.settings.playbackSpeed - 0.1);
      },
    });

    // track navigation
    this.addCommand({
      id: "next-track",
      name: "Next track",
      checkCallback: (checking) => {
        const hasActive = !!this.player.activeText;
        if (checking) {
          return hasActive;
        }
        this.player.activeText?.goToNext();
      },
    });

    this.addCommand({
      id: "previous-track",
      name: "Previous track",
      checkCallback: (checking) => {
        const hasActive = !!this.player.activeText;
        if (checking) {
          return hasActive;
        }
        this.player.activeText?.goToPrevious();
      },
    });

    this.addCommand({
      id: "seek-backward-15",
      name: "Seek backward 15 seconds",
      checkCallback: (checking) => {
        if (checking) return !!this.player.activeText;
        const before = this.audio.currentTime;
        const target = before - 15;
        if (target < 0) {
          this.player.activeText?.goToPrevious();
        } else {
          this.audio.currentTime = target;
        }
      },
    });

    this.addCommand({
      id: "seek-forward-15",
      name: "Seek forward 15 seconds",
      checkCallback: (checking) => {
        if (checking) return !!this.player.activeText;
        this.audio.currentTime = this.audio.currentTime + 15;
      },
    });

    this.addCommand({
      id: "toggle-autoscroll",
      name: "Toggle autoscroll focus",
      checkCallback: (checking) => {
        const hasSettings = !!this.settings;
        if (checking) {
          return hasSettings;
        }
        const newValue = !this.player.autoScrollEnabled;
        if (newValue) {
          this.player.enableAutoScrollAndScrollToCurrent();
        } else {
          this.player.disableAutoScroll();
        }
        // Persist the setting
        this.settings.updateSettings({ autoScrollPlayerView: newValue });
      },
    });

    this._playerSyncDisposer = createPlayerSynchronizer(
      this.player,
      this.bridge,
    );
    this.registerEditorExtension(
      TTSCodeMirror(this.player, this.settings, this.audio, this.bridge),
    );

    // This adds a settings tab so the user can configure various aspects of the plugin
    this.addSettingTab(
      new TTSSettingTab(this.app, this, this.settings, this.player),
    );
  }

  onunload() {
    this.detachedPlayerHost?.destroy();
    this.mobilePlaybackButton?.destroy();
    this.mediaSession?.destroy();
    this.editorAction?.destroy();
    this._playerSyncDisposer?.();
    this.player?.destroy();
    this.audio?.destroy();
    this.bridge?.destroy();
    this.cache?.destroy();
  }

  private notifyMissingSecret(missing: MissingSecret): void {
    const now = Date.now();
    if (
      this._lastMissingSecretNotice?.name === missing.name &&
      now - this._lastMissingSecretNotice.at < 2000
    ) {
      return;
    }
    this._lastMissingSecretNotice = { name: missing.name, at: now };
    new Notice(
      `${MARKETING_NAME}: ${formatMissingSecretMessage(missing.name)}`,
    );
  }

  async loadSettings() {
    this.settings = await pluginSettingsStore(
      () => this.loadData(),
      (data) => this.saveData(data),
      {
        secrets: obsidianSecretStore(this.app),
        onSettingsMigrated: (migration) => {
          if (migration.notice) {
            new Notice(`${MARKETING_NAME}: ${migration.notice}`);
          }
        },
      },
    );

    const audio = await WebAudioSink.create();
    const cache = configurableAudioCache(this.app, this.settings);
    this.cache = cache;
    this.system = createAudioSystem({
      settings: () => this.settings.settings,
      audioSink: () => audio,
      audioStore: (sys) => loadAudioStore({ system: sys }),
      storage: () => cache,
      ttsModel: (system) =>
        ProxiedTTSModel(system.settings, {
          onBeforeConvert: (provider) => {
            this.settings.refreshSecrets();
            void this.settings.migrateSettings(provider);
          },
          getMissingSecret: (provider) =>
            this.settings.getMissingSecrets(provider)[0],
          onMissingSecret: (missing) => {
            this.notifyMissingSecret(missing);
          },
        }),
      chunkLoader: (system) => new ChunkLoader({ system }),
      config: () => ({
        backgroundLoaderIntervalMillis: 1000,
      }),
    });
    this.bridge = new ObsidianBridgeImpl(this.app, this.player, this.settings);
  }
}

export interface ProxiedTTSModelHooks {
  onBeforeConvert?: (provider: ModelProvider) => void;
  getMissingSecret?: (provider: ModelProvider) => MissingSecret | undefined;
  onMissingSecret?: (missing: MissingSecret) => void;
}

export function ProxiedTTSModel(
  settings: TTSPluginSettings,
  hooks?: ProxiedTTSModelHooks,
): TTSModel {
  const getModel = (provider = settings.modelProvider) => {
    return REGISTRY[provider];
  };
  return {
    call: (
      text: string,
      options: TTSModelOptions,
      settings: TTSPluginSettings,
      context?: AudioTextContext,
      signal?: AbortSignal,
    ) => {
      const provider = options.provider ?? settings.modelProvider;
      const missing = hooks?.getMissingSecret?.(provider);
      if (missing) {
        hooks?.onMissingSecret?.(missing);
        const message = formatMissingSecretMessage(missing.name);
        return Promise.reject(
          new TTSErrorInfo(
            "missing keychain secret",
            {
              error: {
                message,
                type: "missing_secret",
                code: "missing_secret",
                param: null,
              },
            },
            400,
          ),
        );
      }
      return getModel(options.provider).call(
        text,
        options,
        settings,
        context,
        signal,
      );
    },
    validateConnection: (settings: TTSPluginSettings) => {
      const missing = hooks?.getMissingSecret?.(settings.modelProvider);
      if (missing) {
        return Promise.resolve(formatMissingSecretMessage(missing.name));
      }
      return getModel(settings.modelProvider).validateConnection(settings);
    },
    convertToOptions: (settings: TTSPluginSettings) => {
      hooks?.onBeforeConvert?.(settings.modelProvider);
      return {
        ...getModel(settings.modelProvider).convertToOptions(settings),
        provider: settings.modelProvider,
      };
    },
  };
}

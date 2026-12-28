import { describe, it, expect, vi } from "vitest";
import { Notice } from "obsidian";
import { REGISTRY, pluginSettingsStore } from "open-tts";
import TTSPlugin, {
  ProxiedTTSModel,
  formatRetiredModelNotice,
} from "./TTSPlugin";

// Mock all the heavy dependencies
vi.mock("./TTSCodemirror", () => ({
  TTSCodeMirror: vi.fn(() => []),
}));

vi.mock("./components/TTSPluginSettingsTab", () => ({
  TTSSettingTab: vi.fn(),
}));

vi.mock("open-tts", () => ({
  loadAudioStore: vi.fn(() => ({})),
  createAudioSystem: vi.fn(() => ({
    audioStore: {},
    audioSink: {},
    settings: { modelProvider: "openai" },
  })),
  ChunkLoader: vi.fn(),
  pluginSettingsStore: vi.fn((_load, _save, opts) => {
    opts?.onRetiredModelMigrated?.({
      provider: "gemini",
      from: "gemini-2.5-flash-preview-tts",
      to: "gemini-3.8-flash-lite-tts",
    });
    return Promise.resolve({
      settings: { modelProvider: "gemini" },
      migrateRetiredModels: vi.fn(() => Promise.resolve([])),
    });
  }),
  MARKETING_NAME: "Aloud",
  MARKETING_NAME_LONG: "Aloud: text to speech",
  REGISTRY: {
    openai: {
      call: vi.fn(),
      validateConnection: vi.fn(),
      convertToOptions: vi.fn((settings: any) => ({
        apiKey: settings.openai_apiKey,
        model: settings.openai_ttsModel,
      })),
    },
    openaicompat: {
      call: vi.fn(),
      validateConnection: vi.fn(),
      convertToOptions: vi.fn((settings: any) => ({
        apiKey: settings.openaicompat_apiKey,
        apiUri: settings.openaicompat_apiBase,
        model: settings.openaicompat_ttsModel,
      })),
    },
  },
}));

vi.mock("open-tts/browser", () => ({
  WebAudioSink: {
    create: vi.fn(() => Promise.resolve({})),
  },
}));

vi.mock("./ObsidianBridge", () => ({
  ObsidianBridgeImpl: vi.fn(() => ({
    triggerSelection: vi.fn(),
    exportAudio: vi.fn(),
    playSelection: vi.fn(),
    playClipboard: vi.fn(),
    destroy: vi.fn(),
  })),
}));

vi.mock("./ObsidianPlayer", () => ({
  configurableAudioCache: vi.fn(() => ({
    destroy: vi.fn(),
  })),
}));

// Mock Obsidian Plugin class and other dependencies
vi.mock("obsidian", () => ({
  Plugin: class MockPlugin {
    app: any;
    manifest: any;
    constructor(app: any, manifest: any) {
      this.app = app;
      this.manifest = manifest;
    }
    loadData() {
      return Promise.resolve({});
    }
    saveData() {
      return Promise.resolve();
    }
    addRibbonIcon() {
      return {} as any;
    }
    addCommand() {}
    addSettingTab() {}
    registerEvent() {}
    registerEditorExtension() {}
  },
  Notice: vi.fn(),
  addIcon: vi.fn(),
}));

describe("TTSPlugin", () => {
  it("should instantiate without crashing", () => {
    const mockApp = {
      workspace: {
        on: vi.fn(),
        off: vi.fn(),
      },
      vault: {
        on: vi.fn(),
        off: vi.fn(),
      },
    } as any;

    const mockManifest = {
      id: "test-plugin",
      name: "Test Plugin",
      version: "1.0.0",
      author: "Test Author",
      minAppVersion: "0.12.0",
      description: "Test plugin description",
    };

    const plugin = new TTSPlugin(mockApp, mockManifest);

    expect(plugin).toBeDefined();
    expect(plugin).toBeInstanceOf(TTSPlugin);
  });

  it("should have required plugin methods", () => {
    const mockApp = {
      workspace: {
        on: vi.fn(),
        off: vi.fn(),
      },
      vault: {
        on: vi.fn(),
        off: vi.fn(),
      },
    } as any;

    const mockManifest = {
      id: "test-plugin",
      name: "Test Plugin",
      version: "1.0.0",
      author: "Test Author",
      minAppVersion: "0.12.0",
      description: "Test plugin description",
    };

    const plugin = new TTSPlugin(mockApp, mockManifest);

    // Check that plugin lifecycle methods exist
    expect(typeof plugin.onload).toBe("function");
    expect(typeof plugin.onunload).toBe("function");
  });

  it("should have audio system properties after instantiation", () => {
    const mockApp = {
      workspace: {
        on: vi.fn(),
        off: vi.fn(),
      },
      vault: {
        on: vi.fn(),
        off: vi.fn(),
      },
    } as any;

    const mockManifest = {
      id: "test-plugin",
      name: "Test Plugin",
      version: "1.0.0",
      author: "Test Author",
      minAppVersion: "0.12.0",
      description: "Test plugin description",
    };

    const plugin = new TTSPlugin(mockApp, mockManifest);

    // These properties are declared in the class type (TypeScript), but not initialized until onload
    // Just verify the plugin exists and has the expected structure
    expect(plugin.settings).toBeUndefined(); // Not initialized yet
    expect(plugin.system).toBeUndefined(); // Not initialized yet
    expect(plugin.bridge).toBeUndefined(); // Not initialized yet
  });

  it("pins the provider on convertToOptions so a provider switch never sends old keys to a new provider", async () => {
    vi.clearAllMocks();
    const settings: any = {
      modelProvider: "openai",
      openai_apiKey: "sk-openai-secret",
      openai_ttsModel: "gpt-4o-mini-tts",
      openaicompat_apiKey: "compat-key",
      openaicompat_apiBase: "https://custom.example.com",
      openaicompat_ttsModel: "tts-1",
    };

    const proxy = ProxiedTTSModel(settings);
    const queuedOptions = proxy.convertToOptions(settings);
    expect(queuedOptions.provider).toBe("openai");

    // Simulate switching providers before a queued chunk or retry dispatches
    settings.modelProvider = "openaicompat";
    await proxy.call("Hello", queuedOptions, settings);

    expect(REGISTRY.openai.call).toHaveBeenCalledWith(
      "Hello",
      queuedOptions,
      settings,
      undefined,
      undefined,
    );
    expect(REGISTRY.openaicompat.call).not.toHaveBeenCalled();
  });

  it("shows one Obsidian Notice when a retired Gemini model is migrated on settings load", async () => {
    vi.clearAllMocks();
    const mockApp = {
      workspace: { on: vi.fn(), off: vi.fn() },
      vault: { on: vi.fn(), off: vi.fn() },
    } as any;
    const mockManifest = {
      id: "test-plugin",
      name: "Test Plugin",
      version: "1.0.0",
      author: "Test Author",
      minAppVersion: "0.12.0",
      description: "Test plugin description",
    };

    const plugin = new TTSPlugin(mockApp, mockManifest);
    await plugin.loadSettings();

    expect(pluginSettingsStore).toHaveBeenCalledTimes(1);
    expect(Notice).toHaveBeenCalledTimes(1);
    expect(Notice).toHaveBeenCalledWith(
      "Aloud: Switched from retired gemini-2.5-flash-preview-tts to gemini-3.8-flash-lite-tts.",
    );
    expect(
      formatRetiredModelNotice({
        provider: "gemini",
        from: "gemini-2.5-pro-preview-tts",
        to: "gemini-3.8-flash-lite-tts",
      }),
    ).toBe(
      "Aloud: Switched from retired gemini-2.5-pro-preview-tts to gemini-3.8-flash-lite-tts.",
    );
  });

  it("runs the pre-call migration hook before dispatching TTS", async () => {
    vi.clearAllMocks();
    const onBeforeCall = vi.fn().mockResolvedValue(undefined);
    const settings: any = {
      modelProvider: "openai",
      openai_apiKey: "sk-test",
      openai_ttsModel: "tts-1",
    };
    const proxy = ProxiedTTSModel(settings, onBeforeCall);
    const options = proxy.convertToOptions(settings);

    await proxy.call("Hello", options, settings);

    expect(onBeforeCall).toHaveBeenCalledWith("openai");
    expect(REGISTRY.openai.call).toHaveBeenCalledTimes(1);
  });
});

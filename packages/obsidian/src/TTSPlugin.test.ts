import { describe, it, expect, vi } from "vitest";
import { Notice } from "obsidian";
import { REGISTRY, pluginSettingsStore } from "open-tts";
import TTSPlugin, { ProxiedTTSModel } from "./TTSPlugin";

// Mock all the heavy dependencies
vi.mock("./TTSCodemirror", () => ({
  TTSCodeMirror: vi.fn(() => []),
}));

vi.mock("./components/TTSPluginSettingsTab", () => ({
  TTSSettingTab: vi.fn(),
}));

vi.mock("open-tts", async () => {
  const actual = await vi.importActual<typeof import("open-tts")>("open-tts");
  return {
    ...actual,
    loadAudioStore: vi.fn(() => ({})),
    createAudioSystem: vi.fn(() => ({
      audioStore: {},
      audioSink: {},
      settings: { modelProvider: "openai" },
    })),
    ChunkLoader: vi.fn(),
    pluginSettingsStore: vi.fn((_load, _save, opts) => {
      opts?.onSettingsMigrated?.({
        provider: "gemini",
        from: "gemini-2.5-flash-preview-tts",
        to: "gemini-3.8-flash-lite-tts",
        notice:
          "Switched from retired gemini-2.5-flash-preview-tts to gemini-3.8-flash-lite-tts.",
      });
      return Promise.resolve({
        settings: { modelProvider: "gemini" },
        migrateSettings: vi.fn(() => Promise.resolve([])),
        refreshSecrets: vi.fn(() => false),
        getMissingSecrets: vi.fn(() => []),
      });
    }),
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
  };
});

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
  });

  it("runs the pre-convert migration hook synchronously before reading provider options", () => {
    vi.clearAllMocks();
    const settings: any = {
      modelProvider: "openai",
      openai_apiKey: "sk-test",
      openai_ttsModel: "tts-1",
    };
    const onBeforeConvert = vi.fn(() => {
      settings.openai_ttsModel = "gpt-realtime-2.1-mini";
    });
    const proxy = ProxiedTTSModel(settings, { onBeforeConvert });
    const options = proxy.convertToOptions(settings);

    expect(onBeforeConvert).toHaveBeenCalledWith("openai");
    expect(options.model).toBe("gpt-realtime-2.1-mini");
  });

  it("blocks synthesis with a non-retryable error without calling the provider when a secret is missing", async () => {
    vi.clearAllMocks();
    const settings: any = {
      modelProvider: "openai",
      openai_apiKey: "",
      openai_ttsModel: "tts-1",
    };
    const onMissingSecret = vi.fn();
    const proxy = ProxiedTTSModel(settings, {
      getMissingSecret: () => ({
        field: "openai_apiKey",
        name: "aloud-openai-api-key",
      }),
      onMissingSecret,
    });
    const options = proxy.convertToOptions(settings);

    await expect(proxy.call("Hello", options, settings)).rejects.toMatchObject({
      isRetryable: false,
      httpErrorCode: 400,
    });
    expect(onMissingSecret).toHaveBeenCalledWith({
      field: "openai_apiKey",
      name: "aloud-openai-api-key",
    });
    expect(REGISTRY.openai.call).not.toHaveBeenCalled();
  });
});

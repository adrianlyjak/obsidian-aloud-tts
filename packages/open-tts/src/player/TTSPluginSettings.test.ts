import { describe, it, expect, vi, afterEach } from "vitest";
import {
  pluginSettingsStore,
  DEFAULT_SETTINGS,
  TTSPluginSettings,
} from "./TTSPluginSettings";
import { GEMINI_RETIREMENT_DATE } from "../models/gemini";
import { OPENAI_API_URL, OPENAI_RETIREMENT_DATE } from "../models/openai";

describe("pluginSettingsStore", () => {
  vi.mock("obsidian", () => ({
    requestUrl: vi.fn(),
    debounce: () => vi.fn(),
  }));
  it("should load default settings when data is undefined", async () => {
    const loadData = async () => undefined;
    const saveData = async (data: unknown) => {};

    const store = await pluginSettingsStore(loadData, saveData);

    expect(store.settings).toEqual(DEFAULT_SETTINGS);
    expect(store.settings.gemini_ttsModel).toBe("gemini-3.8-flash-lite-tts");
    expect(store.settings.openai_ttsModel).toBe("gpt-realtime-2.1-mini");
  });

  it("keeps keys in the keychain, never saves plaintext, and refreshes live keychain changes", async () => {
    const secrets: Record<string, string> = {};
    const keychain = {
      getSecret: (id: string) => secrets[id] ?? null,
      setSecret: (id: string, value: string) => {
        secrets[id] = value;
      },
      listSecrets: () => Object.keys(secrets),
    };
    const saved: unknown[] = [];
    const store = await pluginSettingsStore(
      async () => ({
        ...DEFAULT_SETTINGS,
        version: 2,
        openaicompat_apiKey: "sk-or-123",
        secretNames: null,
      }),
      async (data) => {
        saved.push(JSON.parse(JSON.stringify(data)));
      },
      { secrets: keychain },
    );

    expect(store.usesSecretStore).toBe(true);
    expect(store.settings.openaicompat_apiKey).toEqual("sk-or-123");
    expect(secrets).toEqual({ "aloud-openaicompat-api-key": "sk-or-123" });
    expect(saved.length).toBeGreaterThan(0);

    await store.updateSettings({ playbackSpeed: 1.5 });
    for (const data of saved) {
      expect(JSON.stringify(data)).not.toContain("sk-or-123");
    }

    // Selecting a missing secret records it; adding it later in keychain refreshes without restart
    await store.setSecretName("openai", "openai_apiKey", "synced-openai");
    expect(store.getMissingSecrets("openai")).toEqual([
      { field: "openai_apiKey", name: "synced-openai" },
    ]);
    expect(store.settings.openai_apiKey).toEqual("");

    secrets["synced-openai"] = "sk-added-later";
    expect(store.refreshSecrets()).toBe(true);
    expect(store.getMissingSecrets("openai")).toEqual([]);
    expect(store.settings.openai_apiKey).toEqual("sk-added-later");
    expect(store.refreshSecrets()).toBe(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const cutoff = Date.parse(`${GEMINI_RETIREMENT_DATE}T00:00:00Z`);

  it.each([
    [{}, cutoff - 1, "gemini-3.8-flash-lite-tts"],
    [
      { gemini_apiKey: "", gemini_ttsModel: "gemini-2.5-pro-preview-tts" },
      cutoff - 1,
      "gemini-2.5-pro-preview-tts",
    ],
    [
      { gemini_ttsModel: "gemini-2.5-flash-preview-tts" },
      cutoff - 1,
      "gemini-2.5-flash-preview-tts",
    ],
    [
      {
        gemini_apiKey: "AIza-saved",
        gemini_ttsModel: "gemini-2.5-pro-preview-tts",
      },
      cutoff,
      "gemini-3.8-flash-lite-tts",
    ],
    [
      {
        gemini_apiKey: "AIza-saved",
        gemini_ttsModel: "gemini-2.5-flash-preview-tts",
      },
      cutoff,
      "gemini-3.8-flash-lite-tts",
    ],
  ])(
    "resolves Gemini model on saved installation %j at %i to %s",
    async (saved, now, expectedModel) => {
      vi.useFakeTimers();
      vi.setSystemTime(now);
      const store = await pluginSettingsStore(
        async () => ({ version: 2, ...saved }),
        async () => {},
      );

      expect(store.settings.gemini_ttsModel).toBe(expectedModel);
    },
  );

  it("persists migrated Gemini model once and notifies only once across reloads", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(cutoff);
    let persisted: unknown = {
      version: 2,
      modelProvider: "gemini",
      gemini_apiKey: "AIza-saved",
      gemini_ttsModel: "gemini-2.5-flash-preview-tts",
    };
    const saveData = vi.fn(async (data: unknown) => {
      persisted = { ...(data as Record<string, unknown>) };
    });
    const onSettingsMigrated = vi.fn();

    const firstStore = await pluginSettingsStore(
      async () => persisted,
      saveData,
      { onSettingsMigrated },
    );

    expect(firstStore.settings.gemini_ttsModel).toBe(
      "gemini-3.8-flash-lite-tts",
    );
    expect(saveData).toHaveBeenCalledTimes(1);
    expect(onSettingsMigrated).toHaveBeenCalledTimes(1);
    expect(onSettingsMigrated).toHaveBeenCalledWith({
      provider: "gemini",
      from: "gemini-2.5-flash-preview-tts",
      to: "gemini-3.8-flash-lite-tts",
      notice:
        "Switched from retired gemini-2.5-flash-preview-tts to gemini-3.8-flash-lite-tts.",
    });

    // Reloading persisted settings must not persist or notify again.
    const secondStore = await pluginSettingsStore(
      async () => persisted,
      saveData,
      { onSettingsMigrated },
    );
    expect(secondStore.settings.gemini_ttsModel).toBe(
      "gemini-3.8-flash-lite-tts",
    );
    expect(saveData).toHaveBeenCalledTimes(1);
    expect(onSettingsMigrated).toHaveBeenCalledTimes(1);
  });

  it("silently migrates retired Gemini model when Gemini is inactive with no key", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(cutoff);
    const saveData = vi.fn(async () => {});
    const onSettingsMigrated = vi.fn();

    const store = await pluginSettingsStore(
      async () => ({
        version: 2,
        modelProvider: "openai",
        gemini_apiKey: "",
        gemini_ttsModel: "gemini-2.5-flash-preview-tts",
      }),
      saveData,
      { onSettingsMigrated },
    );

    expect(store.settings.gemini_ttsModel).toBe("gemini-3.8-flash-lite-tts");
    expect(saveData).toHaveBeenCalledTimes(1);
    expect(onSettingsMigrated).not.toHaveBeenCalled();
  });

  it("migrates once when the clock crosses cutoff after startup even under concurrent calls", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(cutoff - 1000);
    const saveData = vi.fn(async () => {});
    const onSettingsMigrated = vi.fn();

    const store = await pluginSettingsStore(
      async () => ({
        version: 2,
        modelProvider: "gemini",
        gemini_apiKey: "AIza-saved",
        gemini_ttsModel: "gemini-2.5-pro-preview-tts",
      }),
      saveData,
      { onSettingsMigrated },
    );
    expect(store.settings.gemini_ttsModel).toBe("gemini-2.5-pro-preview-tts");
    expect(saveData).not.toHaveBeenCalled();

    vi.setSystemTime(cutoff);
    await Promise.all([
      store.migrateSettings("gemini"),
      store.migrateSettings("gemini"),
    ]);

    expect(store.settings.gemini_ttsModel).toBe("gemini-3.8-flash-lite-tts");
    expect(saveData).toHaveBeenCalledTimes(1);
    expect(onSettingsMigrated).toHaveBeenCalledTimes(1);
    expect(onSettingsMigrated).toHaveBeenCalledWith({
      provider: "gemini",
      from: "gemini-2.5-pro-preview-tts",
      to: "gemini-3.8-flash-lite-tts",
      notice:
        "Switched from retired gemini-2.5-pro-preview-tts to gemini-3.8-flash-lite-tts.",
    });
  });

  const openaiCutoff = Date.parse(`${OPENAI_RETIREMENT_DATE}T00:00:00Z`);

  it("persists migrated OpenAI model once with pricing notice and leaves openaicompat untouched", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(openaiCutoff);
    let persisted: unknown = {
      version: 2,
      modelProvider: "openai",
      openai_apiKey: "sk-saved",
      openai_ttsModel: "tts-1",
      openaicompat_ttsModel: "tts-1",
    };
    const saveData = vi.fn(async (data: unknown) => {
      persisted = { ...(data as Record<string, unknown>) };
    });
    const onSettingsMigrated = vi.fn();

    const firstStore = await pluginSettingsStore(
      async () => persisted,
      saveData,
      { onSettingsMigrated },
    );

    expect(firstStore.settings.openai_ttsModel).toBe("gpt-realtime-2.1-mini");
    expect(firstStore.settings.openaicompat_ttsModel).toBe("tts-1");
    expect(saveData).toHaveBeenCalledTimes(1);
    expect(onSettingsMigrated).toHaveBeenCalledTimes(1);
    expect(onSettingsMigrated).toHaveBeenCalledWith({
      provider: "openai",
      from: "tts-1",
      to: "gpt-realtime-2.1-mini",
      notice:
        "Switched from retired tts-1 to gpt-realtime-2.1-mini (note: different pricing).",
    });

    const secondStore = await pluginSettingsStore(
      async () => persisted,
      saveData,
      { onSettingsMigrated },
    );
    expect(secondStore.settings.openai_ttsModel).toBe("gpt-realtime-2.1-mini");
    expect(saveData).toHaveBeenCalledTimes(1);
    expect(onSettingsMigrated).toHaveBeenCalledTimes(1);
  });

  it("silently migrates retired OpenAI model when OpenAI is inactive with no key", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(openaiCutoff);
    const saveData = vi.fn(async () => {});
    const onSettingsMigrated = vi.fn();

    const store = await pluginSettingsStore(
      async () => ({
        version: 2,
        modelProvider: "openaicompat",
        openai_apiKey: "",
        openai_ttsModel: "gpt-4o-mini-tts",
        openaicompat_ttsModel: "tts-1",
      }),
      saveData,
      { onSettingsMigrated },
    );

    expect(store.settings.openai_ttsModel).toBe("gpt-realtime-2.1-mini");
    expect(store.settings.openaicompat_ttsModel).toBe("tts-1");
    expect(saveData).toHaveBeenCalledTimes(1);
    expect(onSettingsMigrated).not.toHaveBeenCalled();
  });

  it("should migrate data (no base url) from version 0 format", async () => {
    const baseData = {
      OPENAI_API_KEY: "test-key",
      OPENAI_API_URL: "",
      model: "test-model",
      ttsVoice: "test-voice",
    };
    const loadData = async () => baseData;
    const saveData = async (data: unknown) => {};

    const store = await pluginSettingsStore(loadData, saveData);

    const expectedSettings: TTSPluginSettings = {
      ...DEFAULT_SETTINGS,
      modelProvider: "openai",
      openai_apiKey: "test-key",
      openai_ttsModel: "test-model",
      openai_ttsVoice: "test-voice",
      version: 2,
    };

    expect(store.settings).toMatchObject(expectedSettings);
  });

  it("should migrate data (openai base url) to from version 0 format", async () => {
    const baseData = {
      OPENAI_API_KEY: "test-key",
      OPENAI_API_URL: OPENAI_API_URL,
      model: "test-model",
      ttsVoice: "test-voice",
    };
    const loadData = async () => baseData;
    const saveData = async (data: unknown) => {};

    const store = await pluginSettingsStore(loadData, saveData);

    const expectedSettings: TTSPluginSettings = {
      ...DEFAULT_SETTINGS,
      modelProvider: "openai",
      openai_apiKey: baseData.OPENAI_API_KEY,
      openai_ttsModel: baseData.model,
      openai_ttsVoice: baseData.ttsVoice,
      version: 2,
    };

    expect(store.settings).toMatchObject(expectedSettings);
  });
  it("should migrate data (custom base url) from version 0 format", async () => {
    const baseData = {
      OPENAI_API_KEY: "test-key",
      OPENAI_API_URL: "https://api.example.com",
      model: "test-model",
      ttsVoice: "test-voice",
    };
    const loadData = async () => baseData;
    const saveData = async (data: unknown) => {};

    const store = await pluginSettingsStore(loadData, saveData);

    const expectedSettings: TTSPluginSettings = {
      ...DEFAULT_SETTINGS,
      modelProvider: "openaicompat",
      openaicompat_apiKey: baseData.OPENAI_API_KEY,
      openaicompat_apiBase: baseData.OPENAI_API_URL,
      openaicompat_ttsModel: baseData.model,
      openaicompat_ttsVoice: baseData.ttsVoice,
      version: 2,
    };

    expect(store.settings).toMatchObject(expectedSettings);
  });

  it("should migrate v1 to v2 format by removing shared fields and preserving provider-specific settings", async () => {
    const v1Data = {
      version: 1,
      modelProvider: "openai",
      // Legacy shared fields that should be removed
      OPENAI_API_KEY: "legacy-key",
      OPENAI_API_URL: "legacy-url",
      model: "legacy-model",
      ttsVoice: "legacy-voice",
      instructions: "legacy-instructions",
      // Provider-specific fields that should be preserved
      openai_apiKey: "correct-key",
      openai_ttsModel: "correct-model",
      openai_ttsVoice: "correct-voice",
      gemini_apiKey: "gemini-key",
      gemini_ttsModel: "gemini-model",
      // Other settings
      chunkType: "paragraph",
      playbackSpeed: 1.5,
    };
    const loadData = async () => v1Data;
    const saveData = async (data: unknown) => {};

    const store = await pluginSettingsStore(loadData, saveData);

    // Should have v2 structure without legacy shared fields
    expect(store.settings.version).toBe(2);
    expect(store.settings).not.toHaveProperty("OPENAI_API_KEY");
    expect(store.settings).not.toHaveProperty("OPENAI_API_URL");
    expect(store.settings).not.toHaveProperty("model");
    expect(store.settings).not.toHaveProperty("ttsVoice");
    expect(store.settings).not.toHaveProperty("instructions");

    // Should preserve provider-specific settings
    expect(store.settings.openai_apiKey).toBe("correct-key");
    expect(store.settings.openai_ttsModel).toBe("correct-model");
    expect(store.settings.openai_ttsVoice).toBe("correct-voice");
    expect(store.settings.gemini_apiKey).toBe("gemini-key");
    expect(store.settings.gemini_ttsModel).toBe("gemini-model");

    // Should preserve other settings
    expect(store.settings.modelProvider).toBe("openai");
    expect(store.settings.chunkType).toBe("paragraph");
    expect(store.settings.playbackSpeed).toBe(1.5);

    // Should have default values for any missing fields
    expect(store.settings.gemini_ttsVoice).toBe(
      DEFAULT_SETTINGS.gemini_ttsVoice,
    );
    expect(store.settings.hume_apiKey).toBe(DEFAULT_SETTINGS.hume_apiKey);
  });

  it("should update model provider and merge settings when using updateModelSpecificSettings", async () => {
    const loadData = async () => ({
      ...DEFAULT_SETTINGS,
      modelProvider: "openai",
    });
    const saveData = async (data: unknown) => {};

    const store = await pluginSettingsStore(loadData, saveData);

    await store.updateModelSpecificSettings("gemini", {
      gemini_apiKey: "new-key",
      gemini_ttsModel: "new-model",
      gemini_ttsVoice: "new-voice",
    });

    expect(store.settings.modelProvider).toEqual("gemini");
    expect(store.settings.gemini_apiKey).toEqual("new-key");
    expect(store.settings.gemini_ttsModel).toEqual("new-model");
    expect(store.settings.gemini_ttsVoice).toEqual("new-voice");
  });

  it("should save data when updateSettings is called", async () => {
    const loadData = async () => ({
      ...DEFAULT_SETTINGS,
    });
    const mock = vi.fn().mockResolvedValue({});
    const store = await pluginSettingsStore(loadData, mock);

    await store.updateSettings({
      cacheType: "vault",
    });
    expect(mock).toHaveBeenCalledWith({
      ...DEFAULT_SETTINGS,
      cacheType: "vault",
    });
    expect(store.settings.cacheType).toEqual("vault");
    expect(mock).toHaveBeenCalledTimes(1);
  });
});

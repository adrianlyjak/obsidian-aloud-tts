import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import React from "react";
import { TTSSettingsTabComponent } from "./TTSSettingsTabComponent";
import {
  AudioStore,
  GEMINI_RETIREMENT_DATE,
  OPENAI_RETIREMENT_DATE,
  TTSPluginSettingsStore,
  modelProviders,
} from "open-tts";
import { createTestAudioStore, createTestSettingsStore } from "./test-utils";

// Mock components that have obsidian dependencies
vi.mock("./IconButton", () => ({
  IconButton: ({ children, onClick }: any) => (
    <button onClick={onClick}>{children}</button>
  ),
  IconSpan: ({ children }: any) => <span>{children}</span>,
  TooltipSpan: ({ children }: any) => <span>{children}</span>,
  Spinner: () => <div>Loading...</div>,
}));

vi.mock("./PlayerView", () => ({
  TTSErrorInfoView: () => <div>Error View</div>,
  TTSErrorInfoDetails: () => <div>Error Details</div>,
}));

// Helper to create test stores
async function createTestStores() {
  const audioStore = createTestAudioStore();
  const settingsStore = await createTestSettingsStore();
  return { audioStore, settingsStore };
}

describe("TTSPluginSettingsTab", () => {
  let stores: { audioStore: AudioStore; settingsStore: TTSPluginSettingsStore };

  beforeEach(async () => {
    stores = await createTestStores();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should render settings and switch between all providers", async () => {
    render(
      <TTSSettingsTabComponent
        store={stores.settingsStore}
        player={stores.audioStore}
      />,
    );

    expect(screen.getByText("Model Provider")).toBeDefined();
    expect(screen.getByRole("button", { name: /play/i })).toBeDefined();

    // Switch through all providers to maximize coverage
    for (const provider of modelProviders) {
      await act(async () => {
        await stores.settingsStore.updateModelSpecificSettings(provider, {});
      });

      // Each provider switch should trigger the update function
      expect(stores.settingsStore.settings.modelProvider).toBe(provider);

      // Just verify the component rendered without crashing for this provider
      expect(screen.getByText("Model Provider")).toBeDefined();
    }
  });

  it("shows retiring Gemini 2.5 models before cutoff and auto-switches while dropping retired options on/after cutoff", async () => {
    const cutoff = Date.parse(`${GEMINI_RETIREMENT_DATE}T00:00:00Z`);
    const readOptions = (selectedLabel: string) =>
      Array.from(
        screen.getByDisplayValue(selectedLabel).querySelectorAll("option"),
      ).map((opt) => [opt.value, opt.textContent, opt.disabled]);

    vi.useFakeTimers();
    vi.setSystemTime(cutoff - 1);
    await act(async () => {
      await stores.settingsStore.updateModelSpecificSettings("gemini", {
        gemini_ttsModel: "gemini-2.5-flash-preview-tts",
      });
    });

    const view = render(
      <TTSSettingsTabComponent
        store={stores.settingsStore}
        player={stores.audioStore}
      />,
    );
    expect(
      readOptions("Gemini 2.5 Flash Preview Text-to-Speech (Retiring)"),
    ).toEqual([
      [
        "gemini-3.8-flash-lite-tts",
        "Gemini 3.8 Flash-Lite Text-to-Speech",
        false,
      ],
      ["gemini-3.8-flash-tts", "Gemini 3.8 Flash Text-to-Speech", false],
      [
        "gemini-2.5-flash-preview-tts",
        "Gemini 2.5 Flash Preview Text-to-Speech (Retiring)",
        false,
      ],
      [
        "gemini-2.5-pro-preview-tts",
        "Gemini 2.5 Pro Preview Text-to-Speech (Retiring)",
        false,
      ],
    ]);
    expect(
      screen.getByText(/Switch to Gemini 3\.8 Flash-Lite Text-to-Speech\./),
    ).toBeDefined();

    vi.setSystemTime(cutoff);
    view.unmount();
    await act(async () => {
      render(
        <TTSSettingsTabComponent
          store={stores.settingsStore}
          player={stores.audioStore}
        />,
      );
    });
    expect(stores.settingsStore.settings.gemini_ttsModel).toBe(
      "gemini-3.8-flash-lite-tts",
    );
    expect(readOptions("Gemini 3.8 Flash-Lite Text-to-Speech")).toEqual([
      [
        "gemini-3.8-flash-lite-tts",
        "Gemini 3.8 Flash-Lite Text-to-Speech",
        false,
      ],
      ["gemini-3.8-flash-tts", "Gemini 3.8 Flash Text-to-Speech", false],
    ]);
  });

  it("marks legacy OpenAI models as retiring before cutoff and auto-switches while dropping retired options on/after cutoff", async () => {
    const cutoff = Date.parse(`${OPENAI_RETIREMENT_DATE}T00:00:00Z`);
    const readOptions = (selectedLabel: string) =>
      Array.from(
        screen.getByDisplayValue(selectedLabel).querySelectorAll("option"),
      ).map((opt) => [opt.value, opt.textContent, opt.disabled]);

    vi.useFakeTimers();
    vi.setSystemTime(cutoff - 1);
    await act(async () => {
      await stores.settingsStore.updateModelSpecificSettings("openai", {
        openai_ttsModel: "tts-1",
      });
    });

    const view = render(
      <TTSSettingsTabComponent
        store={stores.settingsStore}
        player={stores.audioStore}
      />,
    );
    expect(readOptions("tts-1 (Retiring)")).toEqual([
      ["gpt-realtime-2.1-mini", "gpt-realtime-2.1-mini", false],
      ["gpt-4o-mini-tts", "gpt-4o-mini-tts (Retiring)", false],
      ["tts-1", "tts-1 (Retiring)", false],
      ["tts-1-hd", "tts-1-hd (Retiring)", false],
    ]);
    expect(screen.getByText(/being retired by OpenAI/i)).toBeDefined();
    expect(
      screen.getByRole("link", { name: "different pricing" }),
    ).toBeDefined();

    vi.setSystemTime(cutoff);
    view.unmount();
    await act(async () => {
      render(
        <TTSSettingsTabComponent
          store={stores.settingsStore}
          player={stores.audioStore}
        />,
      );
    });
    expect(stores.settingsStore.settings.openai_ttsModel).toBe(
      "gpt-realtime-2.1-mini",
    );
    expect(readOptions("gpt-realtime-2.1-mini")).toEqual([
      ["gpt-realtime-2.1-mini", "gpt-realtime-2.1-mini", false],
    ]);
  });

  it.each<[number, string]>([
    [0, "0 B"],
    [1023, "1023 B"],
    [1024, "1 kB"],
    [1536, "1.5 kB"],
    [1048570, "1023.99 kB"],
    [1048571, "1 MB"],
    [1048575, "1 MB"],
    [1073741000, "1 GB"],
    [1073741823, "1 GB"],
    [1099511627775, "1 TB"],
    [1099511627776, "1 TB"],
    [10995116277760, "10 TB"],
  ])("formats %i bytes of cache usage as %s", async (size, label) => {
    vi.spyOn(stores.audioStore, "getStorageSize").mockResolvedValue(size);
    render(
      <TTSSettingsTabComponent
        store={stores.settingsStore}
        player={stores.audioStore}
      />,
    );
    expect(await screen.findByText(label)).toBeDefined();
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import React from "react";
import { TTSSettingsTabComponent } from "./TTSSettingsTabComponent";
import {
  AudioStore,
  GEMINI_RETIREMENT_DATE,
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

  it("shows retiring Gemini 2.5 models before cutoff and disables retired selection on/after cutoff", async () => {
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
    await act(async () => {
      await stores.settingsStore.updateModelSpecificSettings("gemini", {
        gemini_ttsModel: "gemini-2.5-pro-preview-tts",
      });
    });
    view.rerender(
      <TTSSettingsTabComponent
        store={stores.settingsStore}
        player={stores.audioStore}
      />,
    );
    expect(
      readOptions("Gemini 2.5 Pro Preview Text-to-Speech (Retired)"),
    ).toEqual([
      [
        "gemini-3.8-flash-lite-tts",
        "Gemini 3.8 Flash-Lite Text-to-Speech",
        false,
      ],
      ["gemini-3.8-flash-tts", "Gemini 3.8 Flash Text-to-Speech", false],
      [
        "gemini-2.5-pro-preview-tts",
        "Gemini 2.5 Pro Preview Text-to-Speech (Retired)",
        true,
      ],
    ]);
    expect(
      screen.getByText(
        /has been retired by Google\. Switch to Gemini 3\.8 Flash Text-to-Speech\./,
      ),
    ).toBeDefined();

    await act(async () => {
      await stores.settingsStore.updateModelSpecificSettings("gemini", {
        gemini_ttsModel: "gemini-3.8-flash-lite-tts",
      });
    });
    expect(readOptions("Gemini 3.8 Flash-Lite Text-to-Speech")).toEqual([
      [
        "gemini-3.8-flash-lite-tts",
        "Gemini 3.8 Flash-Lite Text-to-Speech",
        false,
      ],
      ["gemini-3.8-flash-tts", "Gemini 3.8 Flash Text-to-Speech", false],
    ]);
  });
});

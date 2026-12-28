import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import React from "react";
import { TTSSettingsTabComponent } from "./TTSSettingsTabComponent";
import { AudioStore } from "open-tts";
import { TTSPluginSettingsStore, modelProviders } from "open-tts";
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

  it("should render settings and switch between all providers", async () => {
    render(
      <TTSSettingsTabComponent
        store={stores.settingsStore}
        player={stores.audioStore}
      />,
    );

    expect(screen.getByText("Model Provider")).toBeDefined();
    expect(screen.getByRole("button", { name: /play/i })).toBeDefined();

    const supported = screen
      .getAllByRole("option", { name: /Focus supported/ })
      .map((option) => option.textContent);
    expect(supported).toEqual(
      expect.arrayContaining([
        "AWS Polly — Focus supported",
        "ElevenLabs — Focus supported",
      ]),
    );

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
});

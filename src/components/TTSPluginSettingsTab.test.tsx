import { describe, it, expect, vi } from "vitest";
import type { App, Plugin, SettingDefinitionGroup } from "obsidian";
import { createTestAudioStore, createTestSettingsStore } from "../test-utils";
import { TTSSettingTab } from "./TTSPluginSettingsTab";

describe("TTSSettingTab", () => {
  async function createTab() {
    const settings = await createTestSettingsStore();
    const player = createTestAudioStore();
    const tab = new TTSSettingTab({} as App, {} as Plugin, settings, player);
    return { tab, settings, player };
  }

  it("exposes declarative setting definitions for Obsidian 1.13+ search", async () => {
    const { tab } = await createTab();
    const defs = tab.getSettingDefinitions();

    const groups = defs.filter(
      (item): item is SettingDefinitionGroup =>
        "type" in item && item.type === "group",
    );
    expect(groups.map((g) => g.heading ?? g.id)).toEqual([
      "test-voice",
      "Model provider",
      "User interface",
      "Storage",
      "Audio",
    ]);

    const names = groups.flatMap((g) =>
      (g.items ?? []).map((item) => ("name" in item ? item.name : "")),
    );
    expect(names).toEqual([
      "Test voice",
      "Provider",
      "Provider settings",
      "Show player toolbar",
      "Show editor action button",
      "Cache type",
      "Cache duration",
      "Cache disk usage",
      "Audio folder",
      "Document audio destination",
      "Text chunking",
      "Comments",
    ]);
  });

  it("reads and writes declarative control values through the settings store", async () => {
    const { tab, settings } = await createTab();

    expect(tab.getControlValue("modelProvider")).toBe("openai");
    expect(tab.getControlValue("cacheDurationHours")).toBe(168);

    await tab.setControlValue("modelProvider", "gemini");
    expect(settings.settings.modelProvider).toBe("gemini");

    await tab.setControlValue("showPlayerView", "playing");
    expect(settings.settings.showPlayerView).toBe("playing");

    await tab.setControlValue("showEditorActionButton", false);
    expect(settings.settings.showEditorActionButton).toBe(false);

    await tab.setControlValue("cacheType", "vault");
    expect(settings.settings.cacheType).toBe("vault");

    await tab.setControlValue("cacheDurationHours", 24);
    expect(settings.settings.cacheDurationMillis).toBe(24 * 60 * 60 * 1000);
    expect(tab.getControlValue("cacheDurationHours")).toBe(24);

    await tab.setControlValue("audioFolder", "recordings/ ");
    expect(settings.settings.audioFolder).toBe("recordings");

    await tab.setControlValue("audioExportDestination", "vault");
    expect(settings.settings.audioExportDestination).toBe("vault");

    await tab.setControlValue("chunkType", "paragraph");
    expect(settings.settings.chunkType).toBe("paragraph");

    expect(tab.getControlValue("commentHandling")).toBe("read");
    await tab.setControlValue("commentHandling", "skip");
    expect(settings.settings.commentHandling).toBe("skip");
  });

  it("resumes playback on hide when playback was active on open", async () => {
    const { tab, player } = await createTab();
    const play = vi.fn();
    player.activeText = {
      isPlaying: true,
      play,
    } as any;

    tab.containerEl = document.createElement("div") as any;
    (tab.containerEl as any).empty = () => {
      tab.containerEl.innerHTML = "";
    };
    tab.display();
    tab.hide();

    expect(play).toHaveBeenCalledTimes(1);
    tab.hide();
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("mounts React sections in render callbacks and cleans up on teardown", async () => {
    const { tab } = await createTab();
    const defs = tab.getSettingDefinitions();
    const groups = defs.filter(
      (item): item is SettingDefinitionGroup =>
        "type" in item && item.type === "group",
    );
    const providerGroup = groups.find((g) => g.heading === "Model provider");
    const providerSettingsItem = providerGroup?.items?.find(
      (item) => "id" in item && item.id === "provider-settings",
    );
    expect(providerSettingsItem && "render" in providerSettingsItem).toBe(true);

    const el = document.createElement("div") as HTMLElement & {
      empty: () => void;
      addClass: (cls: string) => void;
      removeClass: (cls: string) => void;
    };
    el.classList.add("setting-item");
    el.empty = () => {
      el.innerHTML = "";
    };
    el.addClass = (cls: string) => {
      el.classList.add(cls);
    };
    el.removeClass = (cls: string) => {
      el.classList.remove(cls);
    };

    const cleanup = (providerSettingsItem as any).render({ settingEl: el }, {});
    expect(el.classList.contains("setting-item")).toBe(false);
    expect(el.classList.contains("tts-settings-mount")).toBe(true);
    expect(typeof cleanup).toBe("function");
    cleanup();
  });
});

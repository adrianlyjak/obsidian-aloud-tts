import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import * as React from "react";
import { observable } from "mobx";
import { AudioStore, TTSPluginSettingsStore } from "open-tts";
import { ObsidianBridge } from "../ObsidianBridge";
import { MobilePlaybackPillView } from "./MobilePlaybackPill";

function createMockBridge(isMobile: boolean): ObsidianBridge {
  return {
    isMobile: vi.fn(() => isMobile),
    playSelection: vi.fn(),
    hasOtherTextInFocus: vi.fn(() => false),
  } as unknown as ObsidianBridge;
}

function createMockSettings(): TTSPluginSettingsStore {
  return {
    settings: { playbackSpeed: 1.0 },
  } as unknown as TTSPluginSettingsStore;
}

describe("MobilePlaybackPillView", () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 390,
    });
  });

  afterEach(() => {
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
  });

  it("renders nothing on desktop or when idle", () => {
    const player = observable({
      activeText: null,
      destroy: vi.fn(),
    }) as unknown as AudioStore;

    const { container } = render(
      <MobilePlaybackPillView
        player={player}
        settings={createMockSettings()}
        bridge={createMockBridge(true)}
        onOpenMenu={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();

    const activePlayer = observable({
      activeText: { isPlaying: true, isLoading: false, position: 0 },
    }) as unknown as AudioStore;

    const desktop = render(
      <MobilePlaybackPillView
        player={activePlayer}
        settings={createMockSettings()}
        bridge={createMockBridge(false)}
        onOpenMenu={vi.fn()}
      />,
    );
    expect(desktop.container.firstChild).toBeNull();
  });

  it("renders play/pause, status menu trigger, and stop on phones when active", () => {
    const pause = vi.fn();
    const destroy = vi.fn();
    const onOpenMenu = vi.fn();
    const player = observable({
      activeText: {
        isPlaying: true,
        isLoading: false,
        error: undefined,
        position: 0,
        pause,
        play: vi.fn(),
        currentChunk: undefined,
      },
      destroy,
    }) as unknown as AudioStore;

    render(
      <MobilePlaybackPillView
        player={player}
        settings={createMockSettings()}
        bridge={createMockBridge(true)}
        onOpenMenu={onOpenMenu}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Pause playback" }));
    expect(pause).toHaveBeenCalledTimes(1);

    fireEvent.click(
      screen.getByRole("button", { name: "Open playback controls" }),
    );
    expect(onOpenMenu).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Stop playback" }));
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it.each([
    {
      state: "paused",
      activeText: { isPlaying: false, isLoading: false },
      toggle: "Resume playback",
      indicator: ".tts-mobile-pill-bars-paused",
    },
    {
      state: "loading",
      activeText: { isPlaying: true, isLoading: true },
      toggle: "Pause playback",
      indicator: ".tts-mobile-pill-loading",
    },
    {
      state: "error",
      activeText: {
        isPlaying: true,
        isLoading: false,
        error: { message: "Invalid API key" },
      },
      toggle: "Pause playback",
      indicator: ".tts-mobile-pill-error[title='Invalid API key']",
    },
  ])(
    "shows only the $state indicator when $state",
    ({ activeText, toggle, indicator }) => {
      const { container } = render(
        <MobilePlaybackPillView
          player={observable({ activeText }) as unknown as AudioStore}
          settings={createMockSettings()}
          bridge={createMockBridge(true)}
          onOpenMenu={vi.fn()}
        />,
      );

      screen.getByRole("button", { name: toggle });
      const status = screen.getByRole("button", {
        name: "Open playback controls",
      });
      expect(status.children).toHaveLength(1);
      expect(status.firstElementChild).toBe(container.querySelector(indicator));
      expect(container.firstElementChild?.classList.contains("has-error")).toBe(
        !!activeText.error,
      );
    },
  );
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import * as React from "react";
import { observable } from "mobx";
import { AudioStore } from "open-tts";
import { ObsidianBridge } from "../ObsidianBridge";
import { MobilePlaybackButton } from "./MobilePlaybackButton";

const decodedAudio = {
  sampleRate: 24000,
  getChannelData: () => new Float32Array(1024),
};

function renderButton(
  activeText: object | null,
  isMobile = true,
): { container: HTMLElement; onOpenMenu: () => void } {
  const onOpenMenu = vi.fn();
  const { container } = render(
    <MobilePlaybackButton
      player={observable({ activeText }) as unknown as AudioStore}
      bridge={{ isMobile: () => isMobile } as unknown as ObsidianBridge}
      audioElement={document.createElement("audio")}
      onOpenMenu={onOpenMenu}
    />,
  );
  return { container, onOpenMenu };
}

describe("MobilePlaybackButton", () => {
  beforeEach(() => {
    vi.stubGlobal("innerWidth", 390);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    { name: "idle", activeText: null, isMobile: true },
    { name: "on desktop", activeText: { isPlaying: true }, isMobile: false },
  ])("renders nothing when $name", ({ activeText, isMobile }) => {
    const { container } = renderButton(activeText, isMobile);
    expect(container.firstChild).toBeNull();
  });

  it.each([
    {
      label: "Playing",
      activeText: {
        isPlaying: true,
        currentChunk: { decodedAudio, timelineStartSeconds: 0 },
      },
      indicator: ".tts-audio-visualizer",
    },
    {
      label: "Paused",
      activeText: { isPlaying: false },
      indicator: "[data-icon='play']",
    },
    {
      label: "Loading",
      activeText: { isPlaying: true, isLoading: true },
      indicator: ".tts-spin",
    },
    {
      label: "Playback failed: Invalid API key",
      activeText: { isPlaying: true, error: { message: "Invalid API key" } },
      indicator: "[data-icon='alert-circle']",
    },
  ])(
    "shows '$label' and opens the controls",
    ({ label, activeText, indicator }) => {
      const { onOpenMenu } = renderButton(activeText);

      const button = screen.getByRole("button", {
        name: `${label}. Open playback controls`,
      });
      expect(button.children).toHaveLength(1);
      expect(button.parentElement?.querySelector(indicator)).not.toBeNull();

      fireEvent.click(button);
      expect(onOpenMenu).toHaveBeenCalledTimes(1);
    },
  );
});

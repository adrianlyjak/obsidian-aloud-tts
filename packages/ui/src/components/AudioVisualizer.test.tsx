import { describe, it, expect, vi, afterEach } from "vitest";
import { render } from "@testing-library/react";
import React from "react";
import { DecodedAudioData } from "open-tts";
import { AudioVisualizer } from "./AudioVisualizer";

function parseScaleY(el: Element): number {
  const match = /scaleY\(([0-9.]+)\)/.exec((el as HTMLElement).style.transform);
  return match ? Number(match[1]) : NaN;
}

function makeDecodedAudio(
  sampleRate: number,
  channelData: Float32Array,
): DecodedAudioData {
  return {
    sampleRate,
    length: channelData.length,
    duration: channelData.length / sampleRate,
    numberOfChannels: 1,
    getChannelData: () => channelData,
  };
}

describe("AudioVisualizer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps bars at resting scale for silence and out-of-bounds playback time", () => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    const cancelSpy = vi
      .spyOn(window, "cancelAnimationFrame")
      .mockImplementation(() => {});

    const audio = { currentTime: -1 } as HTMLAudioElement;
    const decoded = makeDecodedAudio(24000, new Float32Array(2400));

    const { container, unmount } = render(
      <AudioVisualizer
        audioElement={audio}
        decodedAudio={decoded}
        timelineStartSeconds={0}
      />,
    );

    const bars = container.querySelectorAll(".tts-audio-visualizer-bar");
    expect(bars).toHaveLength(6);
    for (const bar of Array.from(bars)) {
      expect(parseScaleY(bar)).toBeCloseTo(0.16, 2);
    }

    unmount();
    expect(cancelSpy).toHaveBeenCalled();
    expect(
      container.querySelectorAll(".tts-audio-visualizer-bar"),
    ).toHaveLength(0);
  });

  it("raises bars smoothly in response to voiced audio with tapered outer edges", () => {
    let scheduled: FrameRequestCallback | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      scheduled = cb;
      return 1;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    const sampleRate = 24000;
    const samples = new Float32Array(sampleRate);
    // Multi-harmonic voiced speech-like signal across 250Hz, 700Hz, and 1400Hz
    for (let i = 0; i < samples.length; i++) {
      const t = i / sampleRate;
      samples[i] =
        0.35 * Math.sin(2 * Math.PI * 250 * t) +
        0.35 * Math.sin(2 * Math.PI * 700 * t) +
        0.3 * Math.sin(2 * Math.PI * 1400 * t);
    }

    const audio = { currentTime: 0.1 } as HTMLAudioElement;
    const decoded = makeDecodedAudio(sampleRate, samples);

    const { container } = render(
      <AudioVisualizer
        audioElement={audio}
        decodedAudio={decoded}
        timelineStartSeconds={0}
      />,
    );

    // Advance several 16ms animation frames so attack smoothing settles
    let now = performance.now();
    for (let frame = 0; frame < 8; frame++) {
      now += 16;
      scheduled?.(now);
    }

    const scales = Array.from(
      container.querySelectorAll(".tts-audio-visualizer-bar"),
    ).map(parseScaleY);

    expect(Math.max(...scales)).toBeGreaterThan(0.5);
    expect(Math.max(scales[2], scales[3])).toBeGreaterThan(scales[5]);
  });
});

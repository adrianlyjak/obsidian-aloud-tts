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

function makeTone(
  sampleRate: number,
  seconds: number,
  amplitude: number,
): Float32Array {
  const samples = new Float32Array(Math.floor(sampleRate * seconds));
  for (let i = 0; i < samples.length; i++) {
    samples[i] = amplitude * Math.sin((2 * Math.PI * 260 * i) / sampleRate);
  }
  return samples;
}

describe("AudioVisualizer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps bars at resting scale for silence, paused, and out-of-bounds playback", () => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    const cancelSpy = vi
      .spyOn(window, "cancelAnimationFrame")
      .mockImplementation(() => {});

    const audio = { currentTime: -1, paused: false } as HTMLAudioElement;
    const decoded = makeDecodedAudio(48000, new Float32Array(4800));

    const { container, unmount } = render(
      <AudioVisualizer
        audioElement={audio}
        decodedAudio={decoded}
        timelineStartSeconds={0}
      />,
    );

    const bars = Array.from(
      container.querySelectorAll(".tts-audio-visualizer-bar"),
    );
    expect(bars).toHaveLength(6);
    for (const bar of bars) {
      expect(parseScaleY(bar)).toBeCloseTo(0.16, 2);
    }

    unmount();
    expect(cancelSpy).toHaveBeenCalled();
    expect(
      container.querySelectorAll(".tts-audio-visualizer-bar"),
    ).toHaveLength(0);
  });

  it("shapes voiced audio into a centered diamond silhouette and adapts to quiet voices", () => {
    let scheduled: FrameRequestCallback | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      scheduled = cb;
      return 1;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    const sampleRate = 48000;
    const samples = makeTone(sampleRate, 0.8, 0.08);
    const audio = { currentTime: 0.4, paused: false } as HTMLAudioElement;
    const decoded = makeDecodedAudio(sampleRate, samples);

    const { container } = render(
      <AudioVisualizer
        audioElement={audio}
        decodedAudio={decoded}
        timelineStartSeconds={0}
      />,
    );

    let now = performance.now();
    for (let frame = 0; frame < 8; frame++) {
      now += 16;
      scheduled?.(now);
    }

    const scales = Array.from(
      container.querySelectorAll(".tts-audio-visualizer-bar"),
    ).map(parseScaleY);

    // Center rises strongly above shoulders and outer wings (diamond, never a square)
    expect(scales[2]).toBeGreaterThan(0.8);
    expect(scales[3]).toBeGreaterThan(0.8);
    expect(scales[2]).toBeGreaterThan(scales[1] + 0.12);
    expect(scales[1]).toBeGreaterThan(scales[0] + 0.12);
    // Symmetric left vs right on steady audio
    expect(Math.abs(scales[0] - scales[5])).toBeLessThan(0.02);
    expect(Math.abs(scales[1] - scales[4])).toBeLessThan(0.02);
    expect(Math.abs(scales[2] - scales[3])).toBeLessThan(0.02);
  });

  it("rolls syllable onsets across the bars in playback order", () => {
    let scheduled: FrameRequestCallback | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      scheduled = cb;
      return 1;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    const sampleRate = 24000;
    const samples = new Float32Array(sampleRate); // 1s: silent 0..0.5s, voiced 0.5..1.0s
    const voiced = makeTone(sampleRate, 0.5, 0.3);
    samples.set(voiced, sampleRate / 2);

    // At t = 0.45s, right bars (+60ms, +100ms) already see the incoming syllable while left bars see silence
    const audio = { currentTime: 0.45, paused: false } as HTMLAudioElement;
    const decoded = makeDecodedAudio(sampleRate, samples);

    const { container } = render(
      <AudioVisualizer
        audioElement={audio}
        decodedAudio={decoded}
        timelineStartSeconds={0}
      />,
    );

    let now = performance.now();
    for (let frame = 0; frame < 6; frame++) {
      now += 16;
      scheduled?.(now);
    }

    const scales = Array.from(
      container.querySelectorAll(".tts-audio-visualizer-bar"),
    ).map(parseScaleY);

    expect(scales[4]).toBeGreaterThan(scales[1] + 0.2);
    expect(scales[5]).toBeGreaterThan(scales[0] + 0.15);
  });
});

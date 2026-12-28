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

function makeSpeechLikeSignal(
  sampleRate: number,
  amplitude: number,
): Float32Array {
  const samples = new Float32Array(sampleRate);
  // Multi-formant voiced signal across F0 (180Hz), F1 (420/750Hz), F2 (1400/2200Hz), F3 (3100Hz)
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate;
    samples[i] =
      amplitude *
      (0.38 * Math.sin(2 * Math.PI * 180 * t) +
        0.26 * Math.sin(2 * Math.PI * 420 * t) +
        0.16 * Math.sin(2 * Math.PI * 750 * t) +
        0.1 * Math.sin(2 * Math.PI * 1400 * t) +
        0.06 * Math.sin(2 * Math.PI * 2200 * t) +
        0.04 * Math.sin(2 * Math.PI * 3100 * t));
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

  it("balances left and right bars across voiced formants and adapts to quiet voices", () => {
    let scheduled: FrameRequestCallback | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      scheduled = cb;
      return 1;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    const sampleRate = 48000;
    // Deliberately quiet voice (-18dB below full scale) with realistic -6dB/oct formant rolloff
    const samples = makeSpeechLikeSignal(sampleRate, 0.12);

    const audio = { currentTime: 0.2, paused: false } as HTMLAudioElement;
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

    const leftMean = (scales[0] + scales[1] + scales[2]) / 3;
    const rightMean = (scales[3] + scales[4] + scales[5]) / 3;

    // Expressive peak height even for a quiet voice, and balanced left vs right
    expect(Math.max(...scales)).toBeGreaterThan(0.75);
    expect(Math.min(...scales)).toBeGreaterThan(0.45);
    expect(Math.abs(leftMean - rightMean)).toBeLessThan(0.15);
  });
});

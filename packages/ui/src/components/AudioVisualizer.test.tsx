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

function makeHarmonicSignal(
  sampleRate: number,
  seconds: number,
  components: Array<[number, number]>,
): Float32Array {
  const samples = new Float32Array(Math.floor(sampleRate * seconds));
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate;
    let v = 0;
    for (const [hz, amp] of components) {
      v += amp * Math.sin(2 * Math.PI * hz * t);
    }
    samples[i] = v;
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

  it("shapes multi-formant speech into a balanced vocal arch even for quiet voices", () => {
    let scheduled: FrameRequestCallback | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      scheduled = cb;
      return 1;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    const sampleRate = 48000;
    const samples = makeHarmonicSignal(sampleRate, 0.8, [
      [215, 0.05],
      [470, 0.035],
      [870, 0.022],
      [1520, 0.014],
      [2350, 0.009],
      [3500, 0.006],
    ]);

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
    for (let frame = 0; frame < 14; frame++) {
      now += 16;
      scheduled?.(now);
    }

    const scales = Array.from(
      container.querySelectorAll(".tts-audio-visualizer-bar"),
    ).map(parseScaleY);

    const leftMean = (scales[0] + scales[1] + scales[2]) / 3;
    const rightMean = (scales[3] + scales[4] + scales[5]) / 3;

    // Centered arch: middle dominates shoulders and outer wings, balanced left vs right
    expect(scales[2]).toBeGreaterThan(0.75);
    expect(scales[3]).toBeGreaterThan(0.75);
    expect(scales[2]).toBeGreaterThan(scales[1] + 0.08);
    expect(scales[1]).toBeGreaterThan(scales[0] + 0.1);
    expect(Math.abs(leftMean - rightMean)).toBeLessThan(0.08);
  });

  it("widens the arch smoothly on bright consonants without forming inverted-U spikes", () => {
    let scheduled: FrameRequestCallback | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      scheduled = cb;
      return 1;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    const sampleRate = 24000;
    // First half: warm low vowel (215Hz); second half: crisp upper presence (3500Hz)
    const warmHalf = makeHarmonicSignal(sampleRate, 0.5, [[215, 0.25]]);
    const crispHalf = makeHarmonicSignal(sampleRate, 0.5, [[3500, 0.25]]);
    const samples = new Float32Array(warmHalf.length + crispHalf.length);
    samples.set(warmHalf, 0);
    samples.set(crispHalf, warmHalf.length);

    const audio = { currentTime: 0.25, paused: false } as HTMLAudioElement;
    const decoded = makeDecodedAudio(sampleRate, samples);

    const { container } = render(
      <AudioVisualizer
        audioElement={audio}
        decodedAudio={decoded}
        timelineStartSeconds={0}
      />,
    );

    let now = performance.now();
    for (let frame = 0; frame < 14; frame++) {
      now += 16;
      scheduled?.(now);
    }
    const warmScales = Array.from(
      container.querySelectorAll(".tts-audio-visualizer-bar"),
    ).map(parseScaleY);
    expect(warmScales[2]).toBeGreaterThan(0.75);

    // Move into crisp high-frequency segment: outer wing lifts relative to warm vowel,
    // while the coherent arch keeps the center above the outer edges (no devil-horn spikes)
    audio.currentTime = 0.75;
    for (let frame = 0; frame < 24; frame++) {
      now += 16;
      scheduled?.(now);
    }
    const crispScales = Array.from(
      container.querySelectorAll(".tts-audio-visualizer-bar"),
    ).map(parseScaleY);
    expect(crispScales[5]).toBeGreaterThan(warmScales[5] + 0.08);
    expect(crispScales[2]).toBeLessThan(warmScales[2] - 0.15);
    expect(Math.min(crispScales[2], crispScales[3])).toBeGreaterThanOrEqual(
      Math.max(crispScales[0], crispScales[5]) - 0.05,
    );
  });
});

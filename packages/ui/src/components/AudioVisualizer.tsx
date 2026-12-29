import * as React from "react";
import { DecodedAudioData } from "open-tts";

const BAR_COUNT = 6;
const MIN_SCALE = 0.16;
const FRAME_SECONDS = 0.01;
const WINDOW_SECONDS = 0.016;
const BAR_SPACING_SECONDS = 0.04;
const ATTACK_TAU_MS = 15;
const RELEASE_TAU_MS = 65;
const DYNAMIC_RANGE_DB = 22;
const SILENCE_RMS_THRESHOLD = 3e-4;

// Diamond silhouette so the center rises boldly above tapered outer wings.
const BAR_ENVELOPE = [0.42, 0.72, 1.0, 1.0, 0.72, 0.42];
const BAR_OFFSETS_SECONDS = Array.from(
  { length: BAR_COUNT },
  (_, i) => (i - (BAR_COUNT - 1) / 2) * BAR_SPACING_SECONDS,
);

export interface AudioVisualizerProps {
  audioElement: HTMLAudioElement;
  decodedAudio: DecodedAudioData;
  timelineStartSeconds: number;
  /** CSS class name for the container */
  className?: string;
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  audioElement,
  decodedAudio,
  timelineStartSeconds,
  className = "tts-audio-visualizer",
}) => {
  const ref = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (ref.current && audioElement && decodedAudio) {
      const destroyer = attachVisualizationToDom(
        ref.current,
        audioElement,
        decodedAudio,
        timelineStartSeconds,
      );
      return () => {
        destroyer.destroy();
      };
    }
  }, [audioElement, decodedAudio, timelineStartSeconds]);

  return <div className={className} ref={(x) => (ref.current = x)}></div>;
};

// Precompute a 10ms normalized loudness envelope once per chunk, calibrated to
// this clip's 90th-percentile voiced level with a soft tanh ceiling.
function buildVoiceEnvelope(
  channel: Float32Array,
  sampleRate: number,
): Float32Array {
  if (channel.length === 0 || sampleRate <= 0) {
    return new Float32Array(0);
  }

  const stepSamples = Math.max(1, Math.floor(sampleRate * FRAME_SECONDS));
  const winSamples = Math.max(1, Math.floor(sampleRate * WINDOW_SECONDS));
  const halfWin = winSamples >> 1;
  const frameCount = Math.ceil(channel.length / stepSamples);
  const envDb = new Float32Array(frameCount);
  const activeDb: number[] = [];

  for (let f = 0; f < frameCount; f++) {
    const center = f * stepSamples;
    const start = Math.max(0, center - halfWin);
    const end = Math.min(channel.length, start + winSamples);
    let sumSq = 0;
    let count = 0;
    for (let i = start; i < end; i += 2) {
      const sample = channel[i];
      sumSq += sample * sample;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    const db = 20 * Math.log10(rms + 1e-7);
    envDb[f] = db;
    if (rms > SILENCE_RMS_THRESHOLD) {
      activeDb.push(db);
    }
  }

  if (activeDb.length === 0) {
    return new Float32Array(frameCount);
  }

  activeDb.sort((a, b) => a - b);
  const ceilingDb = Math.max(-36, activeDb[Math.floor(activeDb.length * 0.9)]);
  const floorDb = ceilingDb - DYNAMIC_RANGE_DB;
  const envelope = new Float32Array(frameCount);

  for (let f = 0; f < frameCount; f++) {
    const linear = Math.max(0, (envDb[f] - floorDb) / DYNAMIC_RANGE_DB);
    envelope[f] = Math.tanh(Math.pow(linear, 1.55) * 1.45);
  }
  return envelope;
}

export function attachVisualizationToDom(
  container: HTMLElement,
  audioElement: HTMLAudioElement,
  decodedAudio: DecodedAudioData,
  timelineStartSeconds: number,
): {
  destroy: () => void;
} {
  const envelope = buildVoiceEnvelope(
    decodedAudio.getChannelData(0),
    decodedAudio.sampleRate,
  );
  const lastFrameIndex = envelope.length - 1;
  const smoothed = new Float32Array(BAR_COUNT).fill(MIN_SCALE);

  const bars = Array.from({ length: BAR_COUNT }, () => {
    const bar = document.createElement("div");
    bar.classList.add("tts-audio-visualizer-bar");
    bar.style.transform = `scaleY(${MIN_SCALE})`;
    container.appendChild(bar);
    return bar;
  });

  let frameId: ReturnType<typeof requestAnimationFrame> | undefined;
  let lastFrameMs = performance.now();

  function sampleEnvelope(seconds: number): number {
    if (lastFrameIndex < 0) {
      return 0;
    }
    const idx = seconds / FRAME_SECONDS;
    if (idx < 0 || idx > lastFrameIndex) {
      return 0;
    }
    const i0 = Math.floor(idx);
    if (i0 >= lastFrameIndex) {
      return envelope[lastFrameIndex];
    }
    return envelope[i0] + (envelope[i0 + 1] - envelope[i0]) * (idx - i0);
  }

  function draw(now: number = performance.now()): void {
    frameId = requestAnimationFrame(draw);

    const dt = Math.min(50, Math.max(1, now - lastFrameMs));
    lastFrameMs = now;
    const attackAlpha = 1 - Math.exp(-dt / ATTACK_TAU_MS);
    const releaseAlpha = 1 - Math.exp(-dt / RELEASE_TAU_MS);
    const elapsed = audioElement.currentTime - timelineStartSeconds;
    const active = !audioElement.paused && lastFrameIndex >= 0;

    for (let b = 0; b < BAR_COUNT; b++) {
      const level = active
        ? sampleEnvelope(elapsed + BAR_OFFSETS_SECONDS[b])
        : 0;
      const target = MIN_SCALE + (1 - MIN_SCALE) * (level * BAR_ENVELOPE[b]);
      const prev = smoothed[b];
      const next =
        prev + (target - prev) * (target > prev ? attackAlpha : releaseAlpha);
      smoothed[b] = next;
      bars[b].style.transform = `scaleY(${next.toFixed(3)})`;
    }
  }

  function stopDrawing(): void {
    if (frameId !== undefined) {
      cancelAnimationFrame(frameId);
      frameId = undefined;
    }
  }

  draw(performance.now());

  return {
    destroy() {
      stopDrawing();
      for (const bar of bars) {
        container.removeChild(bar);
      }
    },
  };
}

import FFT from "fft.js";
import * as React from "react";
import { DecodedAudioData } from "open-tts";

const BAR_COUNT = 6;
const FFT_SIZE = 512;
const MIN_SCALE = 0.16;
const NOISE_FLOOR = 0.015;
const GLOBAL_REF_FLOOR = 0.08;
const ATTACK_TAU_MS = 45;
const RELEASE_TAU_MS = 140;

const HANN_WINDOW = new Float32Array(FFT_SIZE);
for (let i = 0; i < FFT_SIZE; i++) {
  HANN_WINDOW[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
}

// Symmetric bell envelope tapering outer bars for a cohesive wave silhouette
const BAR_ENVELOPE = Array.from({ length: BAR_COUNT }, (_, i) => {
  const s = Math.sin(((i + 1) / (BAR_COUNT + 1)) * Math.PI);
  return 0.42 + 0.58 * s;
});

// Gentle tilt compensation so mid/upper vocal formants balance with fundamentals
const BAND_TILT = Array.from(
  { length: BAR_COUNT },
  (_, i) => 1 + (i / (BAR_COUNT - 1)) * 0.45,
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
  const fft = React.useMemo(() => new FFT(FFT_SIZE), [decodedAudio]);
  React.useEffect(() => {
    if (ref.current && audioElement && decodedAudio) {
      const destroyer = attachVisualizationToDom(
        ref.current,
        audioElement,
        decodedAudio,
        fft,
        timelineStartSeconds,
      );
      return () => {
        destroyer.destroy();
      };
    }
  }, [ref.current, audioElement, decodedAudio, timelineStartSeconds, fft]);

  return <div className={className} ref={(x) => (ref.current = x)}></div>;
};

function computeBandRanges(
  sampleRate: number,
  fftSize: number,
): Array<[number, number]> {
  const halfSize = fftSize / 2;
  const minBin = Math.max(1, Math.floor((120 * fftSize) / sampleRate));
  const maxBin = Math.min(
    halfSize - 1,
    Math.max(minBin + BAR_COUNT, Math.floor((4200 * fftSize) / sampleRate)),
  );
  const ranges: Array<[number, number]> = [];
  let prevEnd = minBin - 1;
  for (let i = 0; i < BAR_COUNT; i++) {
    const start = Math.max(
      prevEnd + 1,
      Math.floor(minBin * Math.pow(maxBin / minBin, i / BAR_COUNT)),
    );
    const nextStart = Math.floor(
      minBin * Math.pow(maxBin / minBin, (i + 1) / BAR_COUNT),
    );
    const end = Math.min(maxBin, Math.max(start, nextStart - 1));
    ranges.push([start, end]);
    prevEnd = end;
  }
  return ranges;
}

export function attachVisualizationToDom(
  container: HTMLElement,
  audioElement: HTMLAudioElement,
  decodedAudio: DecodedAudioData,
  fft: FFT,
  timelineStartSeconds: number,
): {
  destroy: () => void;
} {
  const halfSize = fft.size / 2;
  const sampleRate = decodedAudio.sampleRate;
  const channel = decodedAudio.getChannelData(0);
  const bandRanges = computeBandRanges(sampleRate, fft.size);

  // Pre-allocate working buffers once so animation frames never allocate
  const windowed = new Float32Array(fft.size);
  const spectrum = fft.createComplexArray();
  const magnitudes = new Float32Array(halfSize);
  const rawBands = new Float32Array(BAR_COUNT);
  const coupled = new Float32Array(BAR_COUNT);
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
  let globalRef = GLOBAL_REF_FLOOR;

  function sampleSpectrum(): boolean {
    const position = Math.floor(
      (audioElement.currentTime - timelineStartSeconds) * sampleRate,
    );
    if (position < 0 || position >= channel.length) {
      return false;
    }
    const available = Math.min(fft.size, channel.length - position);
    for (let i = 0; i < available; i++) {
      windowed[i] = channel[position + i] * HANN_WINDOW[i];
    }
    for (let i = available; i < fft.size; i++) {
      windowed[i] = 0;
    }

    fft.realTransform(spectrum, windowed);
    const norm = 2 / fft.size;
    for (let i = 0; i < halfSize; i++) {
      const real = spectrum[i * 2];
      const imag = spectrum[i * 2 + 1];
      magnitudes[i] = Math.sqrt(real * real + imag * imag) * norm;
    }
    return true;
  }

  function draw(now: number = performance.now()): void {
    frameId = requestAnimationFrame(draw);

    const dt = Math.min(50, Math.max(1, now - lastFrameMs));
    lastFrameMs = now;
    const attackAlpha = 1 - Math.exp(-dt / ATTACK_TAU_MS);
    const releaseAlpha = 1 - Math.exp(-dt / RELEASE_TAU_MS);
    const refDecay = Math.pow(0.996, dt / 16.67);

    const hasSignal = sampleSpectrum();
    let framePeak = 0;

    if (hasSignal) {
      for (let i = 0; i < BAR_COUNT; i++) {
        const [startBin, endBin] = bandRanges[i];
        let sumSq = 0;
        const count = endBin - startBin + 1;
        for (let bin = startBin; bin <= endBin; bin++) {
          const m = magnitudes[bin];
          sumSq += m * m;
        }
        const rms = Math.sqrt(sumSq / count) * BAND_TILT[i];
        const gated = Math.max(0, rms - NOISE_FLOOR);
        rawBands[i] = gated;
        if (gated > framePeak) {
          framePeak = gated;
        }
      }
    } else {
      rawBands.fill(0);
    }

    globalRef = Math.max(globalRef * refDecay, framePeak, GLOBAL_REF_FLOOR);

    // Light neighbor coupling so bars ripple organically as one voice wave
    for (let i = 0; i < BAR_COUNT; i++) {
      const left = i > 0 ? rawBands[i - 1] : rawBands[i];
      const right = i < BAR_COUNT - 1 ? rawBands[i + 1] : rawBands[i];
      coupled[i] = 0.68 * rawBands[i] + 0.16 * left + 0.16 * right;
    }

    for (let i = 0; i < BAR_COUNT; i++) {
      const normalized = Math.min(1, coupled[i] / globalRef);
      const shaped = Math.pow(normalized, 0.72) * BAR_ENVELOPE[i];
      const target = MIN_SCALE + (1 - MIN_SCALE) * shaped;
      const prev = smoothed[i];
      const alpha = target > prev ? attackAlpha : releaseAlpha;
      const next = prev + (target - prev) * alpha;
      smoothed[i] = next;
      bars[i].style.transform = `scaleY(${next.toFixed(3)})`;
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

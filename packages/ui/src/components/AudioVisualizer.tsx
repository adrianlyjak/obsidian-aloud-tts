import FFT from "fft.js";
import * as React from "react";
import { DecodedAudioData } from "open-tts";

const BAR_COUNT = 6;
const MIN_SCALE = 0.16;
const ATTACK_TAU_MS = 22;
const RELEASE_TAU_MS = 105;
const ENV_RANGE_DB = 28;
const BAND_RANGE_DB = 25;
const PRE_EMPHASIS_HZ = 340;
const SILENCE_RMS_THRESHOLD = 3e-4;

// Six voice-formant bands (Hz) ordered center-out so core speech energy (F0/F1)
// anchors the middle and left/right pairs share matched long-term energy.
const BANDS_HZ: ReadonlyArray<readonly [number, number]> = [
  [1800, 2700],
  [540, 1000],
  [100, 280],
  [280, 540],
  [1000, 1800],
  [2700, 4000],
];

const BAR_WEIGHT = [0.88, 0.96, 1.0, 1.0, 0.96, 0.88];

export interface AudioVisualizerProps {
  audioElement: HTMLAudioElement;
  decodedAudio: DecodedAudioData;
  timelineStartSeconds: number;
  /** CSS class name for the container */
  className?: string;
}

function selectFftSize(sampleRate: number): number {
  return sampleRate >= 36000 ? 1024 : 512;
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  audioElement,
  decodedAudio,
  timelineStartSeconds,
  className = "tts-audio-visualizer",
}) => {
  const ref = React.useRef<HTMLElement | null>(null);
  const fft = React.useMemo(
    () => new FFT(selectFftSize(decodedAudio.sampleRate)),
    [decodedAudio.sampleRate],
  );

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
  }, [audioElement, decodedAudio, timelineStartSeconds, fft]);

  return <div className={className} ref={(x) => (ref.current = x)}></div>;
};

function computeBandBins(
  sampleRate: number,
  fftSize: number,
): Array<[number, number]> {
  const maxBin = fftSize / 2 - 1;
  return BANDS_HZ.map(([loHz, hiHz]) => {
    const start = Math.max(
      1,
      Math.min(maxBin, Math.floor((loHz * fftSize) / sampleRate)),
    );
    const end = Math.max(
      start,
      Math.min(maxBin, Math.floor((hiHz * fftSize) / sampleRate)),
    );
    return [start, end];
  });
}

// Calibrate once against the decoded chunk so the visualizer fits any voice or
// provider loudness immediately without AGC lag or single-peak squashing.
function calibrateVoiceLevels(
  channel: Float32Array,
  sampleRate: number,
  preAlpha: number,
): { envCeilDb: number; bandCeilDb: number } {
  const block = Math.max(2, Math.floor(sampleRate * 0.025));
  if (channel.length <= block) {
    return { envCeilDb: -18, bandCeilDb: -36 };
  }

  const rawActive: number[] = [];
  const preActive: number[] = [];
  for (let start = 1; start + block <= channel.length; start += block) {
    let rawSq = 0;
    let preSq = 0;
    let samples = 0;
    for (let i = 0; i < block; i += 2) {
      const x = channel[start + i];
      const pre = x - preAlpha * channel[start + i - 1];
      rawSq += x * x;
      preSq += pre * pre;
      samples++;
    }
    const rawRms = Math.sqrt(rawSq / samples);
    if (rawRms > SILENCE_RMS_THRESHOLD) {
      rawActive.push(20 * Math.log10(rawRms));
      preActive.push(20 * Math.log10(Math.sqrt(preSq / samples) + 1e-7));
    }
  }

  if (rawActive.length === 0) {
    return { envCeilDb: -18, bandCeilDb: -36 };
  }

  rawActive.sort((a, b) => a - b);
  preActive.sort((a, b) => a - b);
  const idx = Math.floor(rawActive.length * 0.88);
  return {
    envCeilDb: Math.max(-36, rawActive[idx]),
    bandCeilDb: Math.max(-44, preActive[idx]) - 10,
  };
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
  const fftSize = fft.size;
  const sampleRate = decodedAudio.sampleRate;
  const channel = decodedAudio.getChannelData(0);
  const preAlpha = Math.exp((-2 * Math.PI * PRE_EMPHASIS_HZ) / sampleRate);
  const bandBins = computeBandBins(sampleRate, fftSize);
  const { envCeilDb, bandCeilDb } = calibrateVoiceLevels(
    channel,
    sampleRate,
    preAlpha,
  );

  const hann = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
  }

  // Pre-allocate working buffers once so animation frames never allocate
  const windowed = new Float32Array(fftSize);
  const spectrum = fft.createComplexArray();
  const bandLevels = new Float32Array(BAR_COUNT);
  const smoothed = new Float32Array(BAR_COUNT).fill(MIN_SCALE);
  const norm = 2 / fftSize;

  const bars = Array.from({ length: BAR_COUNT }, () => {
    const bar = document.createElement("div");
    bar.classList.add("tts-audio-visualizer-bar");
    bar.style.transform = `scaleY(${MIN_SCALE})`;
    container.appendChild(bar);
    return bar;
  });

  let frameId: ReturnType<typeof requestAnimationFrame> | undefined;
  let lastFrameMs = performance.now();

  function sampleFrame(): number {
    if (audioElement.paused) {
      return 0;
    }
    const position = Math.floor(
      (audioElement.currentTime - timelineStartSeconds) * sampleRate,
    );
    if (position < 0 || position >= channel.length) {
      return 0;
    }

    const available = Math.min(fftSize, channel.length - position);
    let rmsSq = 0;
    for (let i = 0; i < available; i++) {
      const idx = position + i;
      const x = channel[idx];
      const prev = idx > 0 ? channel[idx - 1] : 0;
      rmsSq += x * x;
      windowed[i] = (x - preAlpha * prev) * hann[i];
    }
    for (let i = available; i < fftSize; i++) {
      windowed[i] = 0;
    }

    const envDb = 20 * Math.log10(Math.sqrt(rmsSq / fftSize) + 1e-7);
    const env = Math.max(
      0,
      Math.min(1, (envDb - (envCeilDb - ENV_RANGE_DB)) / ENV_RANGE_DB),
    );
    if (env <= 0) {
      return 0;
    }

    fft.realTransform(spectrum, windowed);
    return env;
  }

  function draw(now: number = performance.now()): void {
    frameId = requestAnimationFrame(draw);

    const dt = Math.min(50, Math.max(1, now - lastFrameMs));
    lastFrameMs = now;
    const attackAlpha = 1 - Math.exp(-dt / ATTACK_TAU_MS);
    const releaseAlpha = 1 - Math.exp(-dt / RELEASE_TAU_MS);

    const env = sampleFrame();
    if (env > 0) {
      const envGain = Math.pow(env, 0.58);
      for (let b = 0; b < BAR_COUNT; b++) {
        const [startBin, endBin] = bandBins[b];
        let energy = 0;
        for (let k = startBin; k <= endBin; k++) {
          const real = spectrum[k * 2] * norm;
          const imag = spectrum[k * 2 + 1] * norm;
          energy += real * real + imag * imag;
        }
        const db = 10 * Math.log10(energy + 1e-12);
        const normBand = Math.max(
          0,
          Math.min(1, (db - (bandCeilDb - BAND_RANGE_DB)) / BAND_RANGE_DB),
        );
        bandLevels[b] = envGain * (0.2 + 0.88 * normBand);
      }
    } else {
      bandLevels.fill(0);
    }

    for (let b = 0; b < BAR_COUNT; b++) {
      const left = b > 0 ? bandLevels[b - 1] : bandLevels[b];
      const right = b < BAR_COUNT - 1 ? bandLevels[b + 1] : bandLevels[b];
      const shaped = Math.min(
        1,
        (0.8 * bandLevels[b] + 0.1 * left + 0.1 * right) * BAR_WEIGHT[b],
      );
      const target = MIN_SCALE + (1 - MIN_SCALE) * shaped;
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

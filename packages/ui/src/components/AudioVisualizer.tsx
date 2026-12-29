import * as React from "react";
import { DecodedAudioData } from "open-tts";

const BAR_COUNT = 6;
const FFT_SIZE = 256;
const MIN_SCALE = 0.16;
const ENV_RANGE_DB = 26;
const BAND_RANGE_DB = 24;
const PRE_EMPHASIS_HZ = 340;
const RISE_OMEGA = 32;
const FALL_OMEGA = 18;

// Squared normalized distance from center for a smooth Gaussian vocal arch.
const BAR_DIST_SQ = [1.0, 0.36, 0.04, 0.04, 0.36, 1.0];

// Center-out contiguous vocal formant bands (Hz) so tonality shapes the arch
// in place without leaning left or breaking into disconnected spikes:
//   0: upper F2/F3 ("ee", "ay")   1: upper F1 ("ah")   2: F0 (vocal chest)
//   3: lower F1 ("oh", "oo")      4: core F2 ("eh")    5: F3 / crisp consonants
const BANDS_HZ: ReadonlyArray<readonly [number, number]> = [
  [1800, 2700],
  [540, 1000],
  [100, 280],
  [280, 540],
  [1000, 1800],
  [2700, 4000],
];

// Precomputed tables for zero-allocation 256-point in-place radix-2 FFT
const HANN = new Float32Array(FFT_SIZE);
const BIT_REV = new Uint16Array(FFT_SIZE);
for (let i = 0; i < FFT_SIZE; i++) {
  HANN[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  let rev = 0;
  for (let bit = 0; bit < 8; bit++) {
    rev = (rev << 1) | ((i >> bit) & 1);
  }
  BIT_REV[i] = rev;
}

const COS_TABLE = new Float32Array(FFT_SIZE / 2);
const SIN_TABLE = new Float32Array(FFT_SIZE / 2);
for (let i = 0; i < FFT_SIZE / 2; i++) {
  const angle = (-2 * Math.PI * i) / FFT_SIZE;
  COS_TABLE[i] = Math.cos(angle);
  SIN_TABLE[i] = Math.sin(angle);
}

function fftInPlace(re: Float32Array, im: Float32Array): void {
  for (let i = 0; i < FFT_SIZE; i++) {
    const j = BIT_REV[i];
    if (j > i) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let size = 2; size <= FFT_SIZE; size <<= 1) {
    const half = size >> 1;
    const step = FFT_SIZE / size;
    for (let start = 0; start < FFT_SIZE; start += size) {
      for (let k = 0; k < half; k++) {
        const twIdx = k * step;
        const wr = COS_TABLE[twIdx];
        const wi = SIN_TABLE[twIdx];
        const even = start + k;
        const odd = even + half;
        const tr = wr * re[odd] - wi * im[odd];
        const ti = wr * im[odd] + wi * re[odd];
        re[odd] = re[even] - tr;
        im[odd] = im[even] - ti;
        re[even] += tr;
        im[even] += ti;
      }
    }
  }
}

function percentile(
  values: number[],
  fraction: number,
  fallback: number,
): number {
  if (values.length === 0) {
    return fallback;
  }
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * fraction)];
}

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

export function attachVisualizationToDom(
  container: HTMLElement,
  audioElement: HTMLAudioElement,
  decodedAudio: DecodedAudioData,
  timelineStartSeconds: number,
): {
  destroy: () => void;
} {
  const sampleRate = decodedAudio.sampleRate;
  const channel = decodedAudio.getChannelData(0);
  // Target ~12kHz effective rate (6kHz Nyquist, 21.3ms window, 46.9Hz/bin)
  const stride = Math.max(1, Math.round(sampleRate / 12000));
  const effRate = sampleRate / stride;
  const preAlpha = Math.exp((-2 * Math.PI * PRE_EMPHASIS_HZ) / effRate);
  const maxBin = FFT_SIZE / 2 - 1;
  const bandBins = BANDS_HZ.map(([loHz, hiHz]): [number, number] => {
    const start = Math.max(
      1,
      Math.min(maxBin, Math.floor((loHz * FFT_SIZE) / effRate)),
    );
    const end = Math.max(
      start,
      Math.min(maxBin, Math.floor((hiHz * FFT_SIZE) / effRate)),
    );
    return [start, end];
  });

  // Pre-allocate working buffers once so animation frames never allocate
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const bandDb = new Float32Array(BAR_COUNT);
  const tone = new Float32Array(BAR_COUNT);
  const rawLevel = new Float32Array(BAR_COUNT);
  const position = new Float32Array(BAR_COUNT).fill(MIN_SCALE);
  const velocity = new Float32Array(BAR_COUNT);
  const norm = 2 / FFT_SIZE;

  function analyzeAt(samplePos: number, outBandDb: Float32Array): number {
    if (samplePos < 0 || samplePos >= channel.length) {
      return -120;
    }
    const available = Math.min(
      FFT_SIZE,
      Math.floor((channel.length - samplePos) / stride),
    );
    if (available < 32) {
      return -120;
    }

    let rmsSq = 0;
    let prev = samplePos >= stride ? channel[samplePos - stride] : 0;
    for (let i = 0; i < available; i++) {
      const sample = channel[samplePos + i * stride];
      rmsSq += sample * sample;
      re[i] = (sample - preAlpha * prev) * HANN[i];
      im[i] = 0;
      prev = sample;
    }
    for (let i = available; i < FFT_SIZE; i++) {
      re[i] = 0;
      im[i] = 0;
    }

    fftInPlace(re, im);

    for (let b = 0; b < BAR_COUNT; b++) {
      const [startBin, endBin] = bandBins[b];
      let power = 0;
      for (let k = startBin; k <= endBin; k++) {
        const rk = re[k] * norm;
        const ik = im[k] * norm;
        power += rk * rk + ik * ik;
      }
      outBandDb[b] = 10 * Math.log10(power + 1e-12);
    }
    return 20 * Math.log10(Math.sqrt(rmsSq / FFT_SIZE) + 1e-7);
  }

  // Sparse one-time calibration so the visualizer fits any voice's pitch and volume
  const sliceCount = Math.min(
    48,
    Math.max(12, Math.floor(channel.length / Math.max(1, sampleRate * 0.08))),
  );
  const rmsSamples: number[] = [];
  const bandSamples: number[][] = Array.from({ length: BAR_COUNT }, () => []);
  const maxStart = Math.max(1, channel.length - FFT_SIZE * stride);
  for (let k = 0; k < sliceCount; k++) {
    const pos = Math.floor(((k + 0.5) / sliceCount) * maxStart);
    const rmsDb = analyzeAt(pos, bandDb);
    if (rmsDb > -52) {
      rmsSamples.push(rmsDb);
      for (let b = 0; b < BAR_COUNT; b++) {
        bandSamples[b].push(bandDb[b]);
      }
    }
  }
  const envCeilDb = Math.max(-36, percentile(rmsSamples, 0.88, -18));
  const bandCeilDb = bandSamples.map((samples) =>
    Math.max(envCeilDb - 52, percentile(samples, 0.86, envCeilDb - 36)),
  );

  const bars = Array.from({ length: BAR_COUNT }, () => {
    const bar = document.createElement("div");
    bar.classList.add("tts-audio-visualizer-bar");
    bar.style.transform = `scaleY(${MIN_SCALE})`;
    container.appendChild(bar);
    return bar;
  });

  let frameId: ReturnType<typeof requestAnimationFrame> | undefined;
  let lastFrameMs = performance.now();

  function draw(now: number = performance.now()): void {
    frameId = requestAnimationFrame(draw);

    // Clamp timestep so backgrounded tabs cannot destabilize spring integration
    const dtSec = Math.min(0.032, Math.max(0.001, (now - lastFrameMs) / 1000));
    lastFrameMs = now;

    let voice = 0;
    if (!audioElement.paused && channel.length > 0 && sampleRate > 0) {
      const samplePos = Math.floor(
        (audioElement.currentTime - timelineStartSeconds) * sampleRate,
      );
      const rmsDb = analyzeAt(samplePos, bandDb);
      const envLin = Math.max(
        0,
        (rmsDb - (envCeilDb - ENV_RANGE_DB)) / ENV_RANGE_DB,
      );
      voice = Math.tanh(Math.pow(envLin, 1.15) * 1.85);
    }

    if (voice > 0) {
      for (let b = 0; b < BAR_COUNT; b++) {
        const bandLin = Math.max(
          0,
          (bandDb[b] - (bandCeilDb[b] - BAND_RANGE_DB)) / BAND_RANGE_DB,
        );
        tone[b] = Math.tanh(Math.pow(bandLin, 1.25) * 1.6);
      }
      const warm = (tone[2] + tone[3]) * 0.5;
      const bright = (tone[0] + tone[1] + tone[4] + tone[5]) * 0.25;
      const brightness = bright / (warm + bright + 0.15);
      // Warm vowels narrow into a focused peak; bright vowels/consonants widen the arch
      const sigma = 0.52 + 0.28 * brightness;
      const twoSigmaSq = 2 * sigma * sigma;
      for (let b = 0; b < BAR_COUNT; b++) {
        const arch = Math.exp(-BAR_DIST_SQ[b] / twoSigmaSq);
        rawLevel[b] = Math.tanh(voice * arch * (0.48 + 0.82 * tone[b]) * 1.45);
      }
    } else {
      rawLevel.fill(0);
    }

    // Elastic neighbor coupling + critically damped spring for liquid, spike-free motion
    for (let b = 0; b < BAR_COUNT; b++) {
      const left = b > 0 ? rawLevel[b - 1] : rawLevel[b] * 0.35;
      const right = b < BAR_COUNT - 1 ? rawLevel[b + 1] : rawLevel[b] * 0.35;
      const coupled = Math.min(
        1,
        (0.72 * rawLevel[b] + 0.14 * left + 0.14 * right) * 1.06,
      );
      const target = MIN_SCALE + (1 - MIN_SCALE) * coupled;
      const omega = target > position[b] ? RISE_OMEGA : FALL_OMEGA;
      const accel =
        omega * omega * (target - position[b]) - 2 * omega * velocity[b];
      velocity[b] += accel * dtSec;
      const next = Math.max(
        MIN_SCALE,
        Math.min(1, position[b] + velocity[b] * dtSec),
      );
      position[b] = next;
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

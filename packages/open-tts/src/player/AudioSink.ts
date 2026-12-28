import { CancellablePromise } from "./CancellablePromise";

export type TrackStatus = "playing" | "paused" | "complete";

export interface DecodedAudioData {
  duration: number;
  length: number;
  numberOfChannels: number;
  sampleRate: number;
  getChannelData(channel: number): Float32Array;
}

/** Seconds on the same clock as AudioSink.currentTime. */
export interface MediaRange {
  start: number;
  end: number;
}

export interface AudioSink {
  /**
   * Indicates whether audio should currently be playing. This can be true
   * while playback is stalled waiting for upstream data.
   */
  readonly isPlaying: boolean;
  readonly ended?: boolean;

  currentTime: number;
  readonly trackStatus: TrackStatus;
  readonly bufferedStart: number | undefined;

  play(): void;
  pause(): void;
  restart(): void;
  setRate(rate: number): void;

  clearMedia(): Promise<void>;
  decodeAudioData(audio: ArrayBuffer): Promise<DecodedAudioData>;
  waitForSeeking(): CancellablePromise<void>;
  switchMedia(data: ArrayBuffer): Promise<void>;
  appendMedia(
    data: ArrayBuffer,
    finalChunk?: boolean,
  ): Promise<MediaRange | void>;
  mediaComplete(): Promise<void>;
  destroy(): void;
}

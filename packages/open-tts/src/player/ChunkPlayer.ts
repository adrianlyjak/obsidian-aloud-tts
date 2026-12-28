import * as mobx from "mobx";
import { ActiveAudioText } from "./ActiveAudioText";
import { AudioSink, DecodedAudioData } from "./AudioSink";
import { AudioSystem } from "./AudioSystem";
import { AudioTextChunk } from "./AudioTextChunk";
import { ChunkLoader } from "./ChunkLoader";
import { CancellablePromise } from "./CancellablePromise";
import { AudioTextContext } from "../models/tts-model";
import { AudioData } from "../models/tts-model";

/**
 * Effectively the inner loop for the audio text.
 *
 * Is loaded with a track: a piece of observable text chunks from the ActiveAudioText.
 *
 * Once created, it listens for play/pause events from the audio sink. Once playing,
 * it starts a process of pre-loading chunks and acting as a data source for the
 * audio sink.
 *
 * Needs to pre-buffer data into the audio sink for seamless playback and easy skipping around.
 *
 * Complicated part is resetting the audio
 *
 */
export class ChunkPlayer {
  private activeAudioText: ActiveAudioText;
  private system: AudioSystem;
  private isDestroyed = false;
  private playbackTimelineEpoch = 0;
  private playbackTimelineCursorSeconds = 0;
  private _seekedAtTime: number | undefined;

  private cancelDemand: { cancel: () => void } | undefined = undefined;
  private cancelMonitorText: { cancel: () => void } | undefined = undefined;
  private pendingAppend: Promise<void> = Promise.resolve();
  private chunkLoader: ChunkLoader;

  constructor({
    activeAudioText,
    system,
  }: {
    activeAudioText: ActiveAudioText;
    system: AudioSystem;
  }) {
    this.activeAudioText = activeAudioText;
    this.system = system;

    this.chunkLoader = new ChunkLoader({
      system,
    });

    mobx.makeObservable(this, {
      _activate: mobx.action,
      _clearChunks: mobx.action,
      _rotateTimelineEpoch: mobx.action,
    });

    this._rotateTimelineEpoch();
    this._activate();
  }

  _rotateTimelineEpoch() {
    this.playbackTimelineEpoch += 1;
    this.playbackTimelineCursorSeconds = 0;
  }

  private _loadAhead(
    maxBufferAhead: number,
    contextSize: number,
  ): CancellablePromise<void> {
    const active = this.activeAudioText;
    const epoch = this.playbackTimelineEpoch;
    let cancelled = false;
    const stopped = (): boolean =>
      cancelled ||
      this.isDestroyed ||
      epoch !== this.playbackTimelineEpoch ||
      this.system.audioStore.activeText !== active;
    const load = async (): Promise<void> => {
      // A pause or chunk transition can replace this loop during an append.
      // Let that write publish its timeline before choosing another chunk.
      await this.pendingAppend;
      while (!stopped()) {
        this.chunkLoader.expireBefore(active.position);
        const next = await loadCheck(
          this.system,
          this.chunkLoader,
          maxBufferAhead,
          stopped,
          contextSize,
        );
        if (!next || stopped()) return;
        const [chunk, audio] = next;
        this.pendingAppend = this._appendChunk(chunk, audio, epoch).catch(
          (error: Error): void => {
            if (epoch === this.playbackTimelineEpoch && chunk.audio === audio)
              chunk.setFailed(error);
          },
        );
        await this.pendingAppend;
        if (chunk.failed) return;
      }
    };
    return CancellablePromise.cancelFn(load(), (): void => {
      cancelled = true;
    });
  }

  private async _appendChunk(
    chunk: AudioTextChunk,
    audio: AudioData,
    epoch: number,
  ): Promise<void> {
    const { audioSink } = this.system;
    const active = this.activeAudioText;
    const chunks = active.audio.chunks;
    const current = (): boolean =>
      epoch === this.playbackTimelineEpoch && chunk.audio === audio;
    const range = await audioSink.appendMedia(
      audio.data.slice(0),
      chunk === chunks[chunks.length - 1],
    );
    if (!current()) return;
    if (range) {
      chunk.setTimeline(range, epoch);
      this.playbackTimelineCursorSeconds = range.end;
      // Decoding is only needed for the waveform when we have media timestamps.
      void audioSink
        .decodeAudioData(audio.data)
        .then((decoded: DecodedAudioData): void => {
          if (current() && chunks.indexOf(chunk) >= active.position - 1) {
            mobx.runInAction(() => {
              chunk.decodedAudio = decoded;
            });
          }
        })
        .catch((): void => {
          /* Playback can continue without a waveform. */
        });
    } else {
      const decoded = await audioSink.decodeAudioData(audio.data);
      if (!current()) return;
      chunk.setDecodedAudioData(
        decoded,
        this.playbackTimelineCursorSeconds,
        epoch,
      );
      this.playbackTimelineCursorSeconds += decoded.duration;
    }

    pruneEvictedChunkState(active, audioSink, this.chunkLoader);
    releaseDecodedAudioBehindPosition(active);
  }

  _shouldBeActive(): boolean {
    return (
      !this.isDestroyed &&
      this.activeAudioText.isPlaying &&
      !!this.system.audioStore.activeText &&
      this.activeAudioText.position !== -1
    );
  }
  /** should only be called when this.active is undefined or the current track is finished*/
  async _activate() {
    const BUFFER_AHEAD = 3;
    const CHUNK_CONTEXT_SIZE = 3; // maybe make this configurable

    let toReset: { indexes: number[] } | { all: true } | undefined = undefined;

    const loopMonitorTextForChanges = (): CancellablePromise<void> => {
      return monitorTextForChanges(
        this.activeAudioText,
        BUFFER_AHEAD,
      ).thenCancellable((x) => {
        if (!toReset) {
          toReset = { indexes: [x] };
        } else if (!("all" in toReset)) {
          toReset.indexes.push(x);
        }
        return loopMonitorTextForChanges();
      });
    };

    while (!this.isDestroyed) {
      this.cancelDemand?.cancel();
      this.cancelDemand = undefined;
      this.cancelMonitorText?.cancel();
      this.cancelMonitorText = undefined;

      if (
        this.activeAudioText.position === -1 &&
        this.system.audioSink.isPlaying
      ) {
        this.system.audioSink.pause();
      }
      if (toReset) {
        if ("all" in toReset) {
          await this._clearAudio();
        } else if ("indexes" in toReset) {
          // TODO - make this incremental, rather than a hard reset
          await this._clearAudio();
        } else {
          throw new Error("Invalid reset state " + JSON.stringify(toReset));
        }
        toReset = undefined;
      }

      if (this.isDestroyed) return;
      const foreground = this._shouldBeActive();
      this.cancelDemand = foreground
        ? this._loadAhead(BUFFER_AHEAD, CHUNK_CONTEXT_SIZE)
        : undefined;
      this.cancelMonitorText = loopMonitorTextForChanges();
      const transitionType = await this._onAudioAudioChanged(foreground);

      if (transitionType === "position-changed") {
        const position = this.activeAudioText.position;
        const target = this.activeAudioText.audio.chunks[position];
        const sink = this.system.audioSink;
        const start = target?.timelineStartSeconds;
        if (
          target?.audio &&
          target.timelineEpoch === this.playbackTimelineEpoch &&
          start != null &&
          start >= (sink.bufferedStart ?? 0)
        ) {
          sink.currentTime = start;
          await sink.waitForSeeking();
        } else {
          await this._clearAudio();
          toReset = undefined;
          while (true) {
            // debounce the updates to the position
            const result = await CancellablePromise.race([
              CancellablePromise.delay(250).thenCancellable(() => "timeout"),
              this._whenPositionChanges(),
            ]);
            if (result === "timeout") {
              break;
            }
          }
          if (this.activeAudioText.position === -1) {
            this.system.audioSink.pause();
          }
        }
      } else if (
        transitionType === "chunk-complete" ||
        (transitionType === "play-paused" &&
          foreground &&
          this.system.audioSink.ended)
      ) {
        // At high rates the media element can finish before the chunk timer fires.
        if (this.system.audioSink.ended) {
          this.activeAudioText.setPosition(-1);
        } else {
          this.activeAudioText.goToNext();
        }
        if (this.activeAudioText.position === -1) {
          this.system.audioSink.pause();
          await this._clearAudio();
        }
      } else if (transitionType === "seeked") {
        const seekedAtTime = this._seekedAtTime;
        this._seekedAtTime = undefined;

        // Check if the seek target is before the buffered range
        const bufferedStart = this.system.audioSink.bufferedStart;
        if (
          seekedAtTime != null &&
          bufferedStart != null &&
          seekedAtTime < bufferedStart
        ) {
          // Before-buffer seek: use timeline metadata to find the target chunk
          const resolved = getChunkPositionForTimelineTime(
            this.activeAudioText,
            seekedAtTime,
          );
          this.activeAudioText.setPosition(resolved);
          toReset = { all: true };
        } else {
          const position = getPositionAccordingToPlayback(
            this.activeAudioText,
            this.system.audioSink,
          );
          this.activeAudioText.setPosition(position.position);
          if (position.type !== "Position") {
            toReset = { all: true };
          }
        }
      } else if (transitionType === "settings-changed") {
        toReset = { all: true };
      }
    }
  }

  _deactivate() {
    this.cancelDemand?.cancel();
    this.cancelDemand = undefined;
    this.cancelMonitorText?.cancel();
    this.cancelMonitorText = undefined;
  }

  destroy() {
    if (this.isDestroyed) {
      return;
    }
    this.isDestroyed = true;
    this.chunkLoader.destroy();
    this._clearAudio().then(() => {});
    this._deactivate();
  }

  async _clearAudio(): Promise<void> {
    this.cancelDemand?.cancel();
    this._rotateTimelineEpoch();
    this._clearChunks();
    this.chunkLoader.expireBefore();
    await this.system.audioSink.clearMedia();
  }

  _clearChunks() {
    for (const chunk of this.activeAudioText.audio.chunks) {
      const wasLoaded = !!chunk.audio;
      chunk.reset();
      if (wasLoaded) {
        this.chunkLoader.uncache(chunk.text);
      }
    }
  }

  _whenPositionChanges(): CancellablePromise<"position-changed"> {
    const position = this.activeAudioText.position;
    return CancellablePromise.from(
      mobx.when(() => this.activeAudioText.position !== position),
    ).thenCancellable<"position-changed">((x) => "position-changed");
  }

  _whenCurrentChunkDonePlaying(): CancellablePromise<"chunk-complete"> {
    return whenCurrentChunkDonePlaying(this.system).thenCancellable(
      () => "chunk-complete",
    );
  }

  _whenSeeked(): CancellablePromise<"seeked"> {
    const baseline = this.system.audioSink.currentTime;
    return this.system.audioSink.waitForSeeking().thenCancellable(() => {
      const newTime = this.system.audioSink.currentTime;
      if (newTime === baseline) {
        // Spurious event (e.g. from clearMedia or chunk loading) — re-listen
        return this._whenSeeked();
      }
      // Capture pre-clamp time synchronously before _onseeked clamps it
      this._seekedAtTime = newTime;
      return "seeked" as const;
    });
  }

  _whenPlayPaused(): CancellablePromise<"play-paused"> {
    const initial = this.system.audioSink.isPlaying;
    return CancellablePromise.from(
      mobx.when(() => this.system.audioSink.isPlaying !== initial),
    ).thenCancellable(() => "play-paused");
  }

  _onAudioAudioChanged(
    foreground: boolean,
  ): CancellablePromise<
    | "position-changed"
    | "chunk-complete"
    | "seeked"
    | "play-paused"
    | "settings-changed"
  > {
    return CancellablePromise.race(
      (
        [
          this._whenPositionChanges(),
          this._whenPlayPaused(),
          this._whenSettingsChange(),
          this._whenSeeked(),
        ] as CancellablePromise<TransitionType>[]
      ).concat(foreground ? [this._whenCurrentChunkDonePlaying()] : []),
    );
  }

  _whenSettingsChange(): CancellablePromise<"settings-changed"> {
    const init = JSON.stringify(
      this.system.ttsModel.convertToOptions(this.system.settings),
    );
    return CancellablePromise.from(
      mobx.when(
        () =>
          JSON.stringify(
            this.system.ttsModel.convertToOptions(this.system.settings),
          ) !== init,
      ),
    ).thenCancellable(() => "settings-changed");
  }
}

const whenCurrentChunkDonePlaying = (
  system: AudioSystem,
): CancellablePromise<void> => {
  const active = system.audioStore.activeText;
  const settings = system.settings;
  const audioSink = system.audioSink;
  const chunk = active?.currentChunk;
  if (!chunk) {
    return CancellablePromise.resolve();
  }
  let previousTime: number | undefined;
  const innerLoop = (): CancellablePromise<void> => {
    if (!active.isPlaying) {
      return CancellablePromise.resolve();
    }
    if (active.currentChunk !== chunk) {
      return CancellablePromise.resolve();
    }
    const chunkEnd = chunk.timelineEndSeconds;
    if (chunkEnd == null) {
      return CancellablePromise.delay(100).thenCancellable(() => innerLoop());
    }
    const currentTime = audioSink.currentTime;
    const remaining = chunkEnd - currentTime;
    // A stalled media clock is not evidence that the next chunk has started.
    if (remaining <= 0.001 || audioSink.ended) {
      return CancellablePromise.resolve();
    }
    const speed = settings.playbackSpeed;
    const playbackMultiple = (remaining * 1000) / speed;
    const playbackChanged = CancellablePromise.from(
      mobx.when(() => settings.playbackSpeed !== speed),
    );
    const stalled = previousTime === currentTime;
    previousTime = currentTime;
    const delayPromise = CancellablePromise.delay(
      Math.max(stalled ? 50 : 8, playbackMultiple),
    );
    return CancellablePromise.race([
      playbackChanged,
      delayPromise,
    ]).thenCancellable(() => innerLoop());
  };
  return chunk.onceLoaded(true).thenCancellable(innerLoop);
};

function getLoadedRange(active: ActiveAudioText): [number, number] {
  let low = active.position; // inclusive
  let high = active.position; // exclusive
  const isLoaded = (x?: AudioTextChunk) => x?.audio && x.duration != null;
  while (low > 0 && isLoaded(active.audio.chunks[low - 1])) {
    low--;
  }
  while (
    high < active.audio.chunks.length &&
    isLoaded(active.audio.chunks[high])
  ) {
    high++;
  }
  return [low, high];
}

function nextToLoad(
  active: ActiveAudioText,
  maxBufferAhead: number,
): number | null {
  if (active.position === -1) {
    return null;
  }
  const max = Math.min(
    active.audio.chunks.length,
    active.position + maxBufferAhead,
  );
  const [_, loadedHigh] = getLoadedRange(active);
  return loadedHigh < max ? loadedHigh : null;
}

/**
 * Finds the index of the chunk that the audio playback is currently at.
 * @returns
 */
export function getPositionAccordingToPlayback(
  active: ActiveAudioText,
  audioSink: AudioSink,
): PlaybackPosition {
  const [start, end] = getLoadedRange(active);
  const loadedWithTimeline = active.audio.chunks
    .slice(start, end)
    .map((chunk, index) => ({
      chunk,
      position: start + index,
    }))
    .filter(
      (item) =>
        item.chunk.timelineStartSeconds != null &&
        item.chunk.timelineEndSeconds != null,
    );
  const activeEpoch = loadedWithTimeline.reduce<number | undefined>(
    (latest, item) => {
      if (item.chunk.timelineEpoch == null) {
        return latest;
      }
      if (latest == null) {
        return item.chunk.timelineEpoch;
      }
      return Math.max(latest, item.chunk.timelineEpoch);
    },
    undefined,
  );
  const loaded =
    activeEpoch != null
      ? loadedWithTimeline.filter(
          (item) => item.chunk.timelineEpoch === activeEpoch,
        )
      : loadedWithTimeline;
  if (loaded.length === 0) {
    return { type: "BeforeLoaded", position: Math.max(0, start - 1) };
  }
  const audioPosition = audioSink.currentTime;

  for (let i = 0; i < loaded.length; i++) {
    const { chunk, position } = loaded[i];
    const chunkStart = chunk.timelineStartSeconds!;
    const chunkEnd = chunk.timelineEndSeconds!;
    if (audioPosition < chunkStart) {
      return { type: "BeforeLoaded", position: Math.max(0, position - 1) };
    }
    if (
      audioPosition < chunkEnd ||
      (audioPosition === chunkEnd &&
        loaded[i + 1]?.chunk.timelineStartSeconds !== chunkEnd)
    ) {
      return { type: "Position", position };
    }
  }
  const lastLoadedPosition = loaded[loaded.length - 1]!.position;
  return {
    type: "AfterLoaded",
    position: Math.min(lastLoadedPosition + 1, active.audio.chunks.length),
  };
}

const indexesToLoad = (
  activeAudioText: ActiveAudioText,
  maxBufferAhead: number,
) => {
  const next = nextToLoad(activeAudioText, maxBufferAhead);
  if (next === null) {
    return [];
  }
  const max = Math.min(
    activeAudioText.audio.chunks.length,
    activeAudioText.position + maxBufferAhead,
  );
  return [...Array(maxBufferAhead).fill(0)]
    .map((_, i) => next + i)
    .filter((x) => x < max);
};

type PlaybackPosition =
  | { type: "BeforeLoaded"; position: number }
  | { type: "AfterLoaded"; position: number }
  | { type: "Position"; position: number };

/**
 * Maps a timeline time (seconds) back to a chunk index using preserved
 * timeline metadata. Evicted chunks retain timelineStartSeconds/timelineEndSeconds
 * even after their audio data is dropped, so this works for seeking into
 * evicted regions. Falls back to chunk 0 if no timeline data is found.
 */
function getChunkPositionForTimelineTime(
  active: ActiveAudioText,
  timeSeconds: number,
): number {
  const chunks = active.audio.chunks;
  // Search all chunks (including evicted) for one whose timeline range contains the target
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (
      chunk.timelineStartSeconds != null &&
      chunk.timelineEndSeconds != null
    ) {
      if (
        timeSeconds >= chunk.timelineStartSeconds &&
        (timeSeconds < chunk.timelineEndSeconds ||
          (timeSeconds === chunk.timelineEndSeconds &&
            chunks[i + 1]?.timelineStartSeconds !== timeSeconds))
      ) {
        return i;
      }
    }
  }
  // If target is before the first chunk with timeline data, return that chunk
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (chunk.timelineStartSeconds != null) {
      if (timeSeconds < chunk.timelineStartSeconds) {
        return i;
      }
    }
  }
  // Fallback: no timeline data at all, go to beginning
  return 0;
}

function pruneEvictedChunkState(
  activeText: ActiveAudioText,
  audioSink: AudioSink,
  chunkLoader: ChunkLoader,
): void {
  const bufferedStart = audioSink.bufferedStart;
  if (bufferedStart == null) {
    return;
  }

  for (const chunk of activeText.audio.chunks) {
    if (!chunk.audio || chunk.timelineEndSeconds == null) {
      continue;
    }
    const chunkEnd = chunk.timelineEndSeconds;
    if (chunkEnd <= bufferedStart) {
      // Playback storage has already evicted this media range. Drop chunk
      // bytes/state so it can be reloaded on demand, but preserve timing
      // metadata for stable seek mapping.
      chunk.evictAudioData();
      chunkLoader.uncache(chunk.text);
    }
  }
}

function releaseDecodedAudioBehindPosition(activeText: ActiveAudioText): void {
  // This is distinct from SourceBuffer eviction:
  // - SourceBuffer eviction (AudioSink) trims media bytes retained by the media element.
  // - This function releases decoded PCM kept on chunk objects.
  //
  // Keep 1 chunk behind for smoother near-backward transitions.
  const currentPos = activeText.position;
  for (let i = 0; i < currentPos - 1; i++) {
    const oldChunk = activeText.audio.chunks[i];
    if (oldChunk?.decodedAudio) {
      oldChunk.releaseDecodedAudio();
    }
  }
}

function getContext(
  chunks: AudioTextChunk[],
  index: number,
  audioContextChunks: number,
): AudioTextContext {
  const before = chunks.slice(Math.max(0, index - audioContextChunks), index);
  const after = chunks.slice(index + 1, index + 1 + audioContextChunks);
  return {
    textBefore: before.map((x) => x.text).join(""),
    textAfter: after.map((x) => x.text).join(""),
  };
}

/**
 * Loads the next audio, if any.
 * @param audioContextChunks - the number of chunks to include in the "context" when calling the TTS model.
 *                             To make audio transitions smoother.
 */
const loadCheck = async (
  system: AudioSystem,
  chunkLoader: ChunkLoader,
  maxBufferAhead: number,
  isCancelled: () => boolean,
  audioContextChunks: number,
): Promise<[AudioTextChunk, AudioData] | undefined> => {
  const activeText = system.audioStore.activeText!;

  const indexes = indexesToLoad(activeText, maxBufferAhead);

  if (indexes.length === 0) {
    return;
  }

  const chunks = activeText.audio.chunks;

  // kick off the preload
  const modelOpts = system.ttsModel.convertToOptions(system.settings);

  for (const index of indexes) {
    const chunk = chunks[index];
    const context = getContext(chunks, index, audioContextChunks);
    if (chunk?.text.trim()) {
      chunkLoader.preload(chunk.text, modelOpts, index, context);
    }
  }

  const position = indexes[0];
  const chunk = chunks[position];
  const context = getContext(chunks, position, audioContextChunks);
  const text = chunk.text;

  // then wait for the next one to complete
  chunk.setLoading();

  let audio: AudioData;
  try {
    audio = await chunkLoader.load(text, modelOpts, context);
  } catch (error: unknown) {
    if (!isCancelled()) {
      chunk.setFailed(
        error instanceof Error ? error : new Error("Audio loading failed"),
      );
    }
    return;
  }

  if (isCancelled()) return;
  chunk.setLoaded(audio);
  return [chunk, audio];
};

function monitorTextForChanges(
  active: ActiveAudioText,
  maxBufferAhead: number,
): CancellablePromise<number> {
  const [low, high] = getLoadedRange(active);
  const toLoad = indexesToLoad(active, maxBufferAhead);
  const toMonitor = active.audio.chunks.slice(low, high + toLoad.length);

  function getState() {
    return toMonitor.map((x) => x.rawText);
  }
  function diffIndex(a: string[], b: string[]) {
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        return i;
      }
    }
    return -1;
  }
  const before = getState();
  return CancellablePromise.from(
    mobx.when(() => diffIndex(getState(), before) !== -1),
  ).thenCancellable((x) => {
    return diffIndex(getState(), before);
  });
}

type TransitionType =
  | "position-changed"
  | "play-paused"
  | "settings-changed"
  | "chunk-complete"
  | "seeked";

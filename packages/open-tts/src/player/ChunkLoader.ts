import * as mobx from "mobx";
import { AudioSystem } from "./AudioSystem";
import {
  AudioTextContext,
  TTSErrorInfo,
  TTSModelOptions,
} from "../models/tts-model";
import { AudioData } from "../models/tts-model";
import { convertToPlayableFormat } from "../util/audioProcessing";
import { resolveRetiredModelOptions } from "./TTSPluginSettings";

/** manages loading and caching of tracks */
export class ChunkLoader {
  private MAX_BACKGROUND_REQUESTS = 3;
  private MAX_LOCAL_TTL_MILLIS = 60 * 1000;

  private system: AudioSystem;
  private backgroundQueue: BackgroundRequest[] = [];
  private backgroundActiveCount = 0;
  private localCache: CachedAudio[] = [];
  private backgroundRequestProcessor: IntervalDaemon;
  private garbageCollector: IntervalDaemon;
  private abortController = new AbortController();

  constructor({ system }: { system: AudioSystem }) {
    this.system = system;

    this.backgroundRequestProcessor = IntervalDaemon(
      this.processBackgroundQueue.bind(this),
      { interval: system.config.backgroundLoaderIntervalMillis },
    );
    this.garbageCollector = IntervalDaemon(this.processGarbage.bind(this), {
      interval: this.MAX_LOCAL_TTL_MILLIS / 2,
    }).startIfNot();
  }

  expireBefore = (
    position: number = this.system.audioStore?.activeText?.position ?? 0,
  ): void => {
    this.backgroundQueue = this.backgroundQueue.filter(
      (x) => !(x.position < position),
    );
  };

  /**
   * Removes locally cached audio (e.g., if ArrayBuffer becomes detached).
   * Does not affect storage cache.
   */
  uncache(text: string): void {
    this.localCache = this.localCache.filter((x) => x.text !== text);
  }

  preload(
    text: string,
    options: TTSModelOptions,
    position: number,
    context: AudioTextContext = {},
  ): void {
    // Check if already queued
    const found = this.backgroundQueue.find(
      (x) => x.text === text && mobx.comparer.structural(x.options, options),
    );
    if (found) {
      return;
    }

    // Check if already in local memory cache (loading or loaded)
    const loaded = this.localCache.find(
      (x) => x.text === text && mobx.comparer.structural(x.options, options),
    );
    if (loaded) {
      return;
    }
    this.backgroundQueue.push({
      text,
      options,
      requestedTime: Date.now(),
      context,
      position,
    });
    this.backgroundRequestProcessor.startIfNot();
  }

  async load(
    text: string,
    options: TTSModelOptions,
    context: AudioTextContext = {},
  ): Promise<AudioData> {
    const existing = this.localCache.find(
      (x) => x.text === text && mobx.comparer.structural(x.options, options), // Use structural comparison
    );

    if (existing) {
      existing.requestedTime = Date.now();
      return existing.result;
    } else {
      const audio = this.createCachedAudio(text, options, context);
      this.localCache.push(audio);
      return audio.result;
    }
  }

  destroy(): void {
    this.abortController.abort();
    this.backgroundRequestProcessor.stop();
    this.garbageCollector.stop();
    // Clear caches and queue on destroy
    this.localCache = [];
    this.backgroundQueue = [];
    this.backgroundActiveCount = 0;
  }

  private createCachedAudio(
    text: string,
    options: TTSModelOptions,
    context: AudioTextContext = {},
  ): CachedAudio {
    const audio: CachedAudio = {
      text,
      options,
      requestedTime: Date.now(),
      result: null as unknown as Promise<AudioData>,
    };
    audio.result = this.tryLoadTrack(audio, 0, 3, context).catch((e) => {
      this.destroyCachedAudio(audio);
      throw e;
    });
    // Background preloads may fail before any foreground caller awaits audio.result.
    audio.result.catch(() => {});
    return audio;
  }

  private destroyCachedAudio(audio: CachedAudio): void {
    const index = this.localCache.indexOf(audio);
    if (index !== -1) {
      this.localCache.splice(index, 1);
    }
  }

  // Processes the queue
  private processBackgroundQueue(): boolean {
    if (this.backgroundActiveCount >= this.MAX_BACKGROUND_REQUESTS) {
      return true;
    }
    if (this.backgroundQueue.length === 0) {
      return false;
    }

    const item = this.backgroundQueue.shift()!; // Take one item
    const itemOptions: TTSModelOptions = item.options;

    this.backgroundActiveCount += 1; // Increment active *requests* count by 1
    this.load(item.text, itemOptions, item.context)
      .catch(() => {})
      .finally(() => {
        if (this.abortController.signal.aborted) {
          return;
        }
        this.backgroundActiveCount -= 1;
        this.processBackgroundQueue(); // Check for more work
      });

    return true; // Keep processor running if queue might still have items or requests are active
  }

  private processGarbage(): boolean {
    this.localCache = this.localCache.filter(
      (entry) => Date.now() - entry.requestedTime < this.MAX_LOCAL_TTL_MILLIS,
    );
    return true;
  }

  private async tryLoadTrack(
    audioEntry: CachedAudio,
    attempt: number = 0,
    maxAttempts: number = 3,
    context: AudioTextContext = {},
  ): Promise<AudioData> {
    const signal = this.abortController.signal;
    if (signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    try {
      return await this.loadTrack(audioEntry, context, signal);
    } catch (ex) {
      if (
        signal.aborted ||
        (ex instanceof DOMException && ex.name === "AbortError")
      ) {
        throw ex;
      }
      console.warn("error loading track", ex);
      const errorInfo = ex instanceof TTSErrorInfo ? ex : undefined;
      const canRetry =
        attempt < maxAttempts && (errorInfo ? errorInfo.isRetryable : true);
      if (!canRetry) {
        throw ex;
      } else {
        await delayWithAbort(250 * Math.pow(2, attempt), signal);
        return await this.tryLoadTrack(
          audioEntry,
          attempt + 1,
          maxAttempts,
          context,
        );
      }
    }
  }

  /** non-stateful function (barring layers of caching and API calls) */
  private async loadTrack(
    audioEntry: CachedAudio,
    context: AudioTextContext = {},
    signal?: AbortSignal,
  ): Promise<AudioData> {
    const { text, options } = audioEntry;
    // Check cache for mp3 (the playable format we store)
    const cached = await this.system.storage.getAudio(text, options, "mp3");
    if (cached) {
      return cached;
    }

    const effectiveOptions = resolveRetiredModelOptions(
      options,
      this.system.settings,
    );
    if (effectiveOptions !== options) {
      const existingReplacement = this.localCache.find(
        (x) =>
          x !== audioEntry &&
          x.text === text &&
          mobx.comparer.structural(x.options, effectiveOptions),
      );
      if (existingReplacement) {
        return existingReplacement.result;
      }
      audioEntry.options = effectiveOptions;
      const cachedReplacement = await this.system.storage.getAudio(
        text,
        effectiveOptions,
        "mp3",
      );
      if (cachedReplacement) {
        return cachedReplacement;
      }
    }

    // Call provider and convert to playable format
    const audio = await this.system.ttsModel.call(
      text,
      effectiveOptions,
      this.system.settings,
      context,
      signal,
    );
    const playable = await convertToPlayableFormat(audio);

    // Cache the mp3
    await this.system.storage.saveAudio(text, effectiveOptions, playable);

    return playable;
  }
}

// --- Helper Interfaces and Functions ---
function delayWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

interface IntervalDaemon {
  stop: () => IntervalDaemon;
  startIfNot: () => IntervalDaemon;
}

type ShouldContinue = boolean;

/** runs the work function every interval, until the work function returns false. Can be stopped and started. */
export function IntervalDaemon(
  doWork: () => ShouldContinue,
  opts: {
    interval: number;
  },
): IntervalDaemon {
  let timer: undefined | ReturnType<typeof setInterval>;
  const processor: IntervalDaemon = {
    stop: () => {
      if (timer) {
        clearInterval(timer);
        timer = undefined;
      }
      return processor;
    },
    startIfNot: () => {
      if (timer !== undefined) {
        return processor;
      }
      let shouldContinue = true;
      try {
        shouldContinue = doWork();
      } catch (ex) {
        // Decide whether to stop or continue based on error? For now, assume continue.
        shouldContinue = true;
      }
      if (shouldContinue) {
        timer = setInterval(() => {
          let shouldContinueInterval = true;
          try {
            shouldContinueInterval = doWork();
          } catch (ex) {
            // Decide whether to stop or continue based on error? For now, assume continue.
            shouldContinueInterval = true;
          }
          if (!shouldContinueInterval) {
            processor.stop();
          }
        }, opts.interval);
      }
      return processor;
    },
  };
  return processor;
}

interface BackgroundRequest {
  /** the text that was requested */
  text: string;
  /** the options used to generate this audio */
  options: TTSModelOptions;
  /** the time the request was made. Milliseconds since Unix Epoch */
  requestedTime: number;
  /** the context that was requested */
  context: AudioTextContext;
  /** the position that was requested */
  position: number;
}

interface CachedAudio {
  /** the text that was requested */
  readonly text: string;
  /** the index for the text */
  readonly index?: number;
  /** the options used to generate this audio */
  options: TTSModelOptions;
  /** the final result of the request across retries */
  result: Promise<AudioData>;
  /** the time the request was made. Milliseconds since Unix Epoch. May be updated to prevent deletion */
  requestedTime: number;
}

import { observable, runInAction } from "mobx";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { observer } from "mobx-react-lite";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  X,
} from "lucide-react";
import {
  PLAYBACK_SPEEDS,
  REGISTRY,
  ReaderNote,
  AudioSink,
  AudioStore,
  cleanMarkup,
  TTSPluginSettingsStore,
} from "open-tts";
import {
  SILENT_BASE_WPM,
  audioTimeline,
  Mode,
  readingUnits,
  silentTimeline,
  unitIndex,
} from "./focusTimeline";

import { OrpText } from "./OrpText";
import { ReaderLocation } from "./ReaderLocation";
import { IconButton } from "./IconButton";

interface ReaderOptions {
  player: AudioStore;
  settings: TTSPluginSettingsStore;
  sink: AudioSink;
  selection?: string;
  getNote?: () => ReaderNote | undefined;
  getSelection?: () => string;
  onPlaySelection?: () => void;
}

interface ReaderSession {
  host: HTMLElement;
  close: (restoreFocus?: boolean) => void;
}

const readers = observable.map<AudioStore, ReaderSession>(undefined, {
  deep: false,
});

export function closeFocusReader(player: AudioStore, host?: HTMLElement): void {
  const session = readers.get(player);
  if (!host || session?.host === host) session?.close(false);
}

export function hasFocusReader(player: AudioStore): boolean {
  return readers.has(player);
}

export function toggleFocusReader(
  options: ReaderOptions,
  host: HTMLElement | undefined,
): void {
  if (!host) return;
  const { player } = options;
  const current = readers.get(player);
  if (current?.host === host) {
    current.close();
    return;
  }
  current?.close(false);
  const doc = host.ownerDocument;
  const pane = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  pane.className = "tts-focus";
  const previous = doc.activeElement as HTMLElement | null;
  const scroll = host.querySelector<HTMLElement>(":scope > .cm-scroller");
  const wasInert = scroll?.inert;
  if (scroll) scroll.inert = true;
  host.setAttribute("data-tts-reading", "");
  host.append(pane);
  const root = createRoot(pane);
  if (options.selection) player.activeText?.pause();
  const cleanup = (): void => close(false);
  const close = (restoreFocus = true): void => {
    doc.defaultView?.removeEventListener("pagehide", cleanup);
    runInAction(() => readers.delete(player));
    root.unmount();
    pane.remove();
    host.removeAttribute("data-tts-reading");
    if (scroll) scroll.inert = !!wasInert;
    if (restoreFocus && previous?.isConnected)
      previous.focus({ preventScroll: true });
  };
  runInAction(() => readers.set(player, { host, close }));
  doc.defaultView?.addEventListener("pagehide", cleanup);
  root.render(<FocusReader {...options} close={() => close()} />);
}

export const FocusReaderButton = observer(
  ({
    host,
    ...options
  }: ReaderOptions & { host: HTMLElement }): React.ReactElement => {
    const selected = readers.get(options.player)?.host === host;
    return (
      <IconButton
        icon="target"
        tooltip={selected ? "Exit Focus Reader" : "Open Focus Reader"}
        pressed={selected}
        highlight={selected}
        onClick={() => toggleFocusReader(options, host)}
      />
    );
  },
);

export const FocusReader = observer(
  ({
    player,
    settings,
    sink,
    selection: initialSelection,
    getNote,
    getSelection,
    onPlaySelection,
    close,
  }: ReaderOptions & { close: () => void }): React.ReactElement => {
    const root = React.useRef<HTMLElement>(null);
    const headingId = React.useId();
    React.useLayoutEffect(() => {
      root.current?.focus();
    }, []);
    const [note] = React.useState(() => getNote?.());
    const [selection, setSelection] = React.useState(initialSelection);
    const [selectedText] = React.useState(() =>
      initialSelection ? undefined : getSelection?.(),
    );
    const preview = React.useMemo(
      () => (selectedText ? cleanMarkup(selectedText) : ""),
      [selectedText],
    );
    const silent = selection !== undefined;
    const active = silent ? null : player.activeText;
    const done = active?.position === -1;
    const chunks = active?.audio.chunks;
    const chunk = done ? chunks?.[chunks.length - 1] : active?.currentChunk;
    const text = React.useMemo(
      () => (silent ? cleanMarkup(selection ?? "") : (chunk?.text ?? "")),
      [selection, silent, chunk?.text],
    );
    const local = React.useMemo(
      () => (silent ? silentTimeline(text) : undefined),
      [silent, text],
    );
    const start = chunk?.timelineStartSeconds;
    const duration = chunk?.duration;
    const marks = chunk?.audio?.wordTimings;
    const { modelProvider, elevenlabs_wordTimings, polly_wordTimings } =
      settings.settings;
    const focusEnabled =
      !!REGISTRY[modelProvider].providesWordTimings ||
      (modelProvider === "elevenlabs" && !!elevenlabs_wordTimings) ||
      (modelProvider === "polly" && !!polly_wordTimings);
    const mode = settings.settings.focusMode ?? "Phrase";
    const orp = settings.settings.focusOrp ?? false;
    const wpm = settings.settings.focusWpm ?? SILENT_BASE_WPM;
    const words = React.useMemo(
      () => local?.words ?? audioTimeline(text, marks, duration, focusEnabled),
      [local, text, marks, duration, focusEnabled],
    );
    const units = React.useMemo(
      () => readingUnits(text, words, mode),
      [text, words, mode],
    );
    const elapsed = React.useRef(0);
    const [running, setRunning] = React.useState(false);
    const [index, setIndex] = React.useState(0);
    const playing = local ? running : !!active?.isPlaying;
    const finished = done || (!!local && elapsed.current >= local.duration);
    const unit = units[index];
    const timed = !!units.length;
    const loading = active?.isLoading;
    const error = active?.error;
    const seek = (seconds: number): void => {
      if (local) elapsed.current = seconds;
      else if (start != null) sink.currentTime = start + seconds;
      setIndex(unitIndex(units, seconds));
    };

    React.useLayoutEffect(() => {
      const doc = root.current!.ownerDocument;
      const win = doc.defaultView!;
      let frame = 0,
        last = win.performance.now(),
        previous = -2;
      const tick = (): void => {
        const now = win.performance.now();
        if (local && playing) {
          elapsed.current +=
            (Math.max(0, now - last) * wpm) / (1000 * SILENT_BASE_WPM);
          if (elapsed.current >= local.duration) setRunning(false);
        }
        last = now;
        const position = unitIndex(
          units,
          local ? elapsed.current : sink.currentTime - (start ?? 0),
        );
        if (position !== previous) {
          previous = position;
          setIndex(position);
        }
        if (playing && !doc.hidden && units.length)
          frame = win.requestAnimationFrame(tick);
      };
      const refresh = (): void => {
        win.cancelAnimationFrame(frame);
        last = win.performance.now();
        tick();
      };
      const audio = (sink as AudioSink & { audioElement?: HTMLAudioElement })
        .audioElement;
      doc.addEventListener("visibilitychange", refresh);
      audio?.addEventListener("seeked", refresh);
      refresh();
      return () => {
        win.cancelAnimationFrame(frame);
        doc.removeEventListener("visibilitychange", refresh);
        audio?.removeEventListener("seeked", refresh);
      };
    }, [local, units, wpm, playing, sink, start, chunk?.timelineEpoch]);

    const toggle = (): void => {
      if (local) {
        if (finished) seek(0);
        setRunning(!running);
      } else if (active) {
        if (done) active.setPosition(0);
        if (playing) active.pause();
        else active.play();
      } else onPlaySelection?.();
    };
    const sentence = unit?.sentence ?? 0;
    const { first, next, previous } = React.useMemo(() => {
      const first = units.findIndex((u) => u.sentence === sentence);
      const next = units.findIndex((u) => u.sentence > sentence);
      const previous =
        first > 0
          ? units.find((u) => u.sentence === units[first - 1].sentence)
          : undefined;
      return { first, next, previous };
    }, [units, sentence]);
    const navigate = (direction: number): void => {
      // The last navigation button can become disabled and drop keyboard focus.
      root.current?.focus({ preventScroll: true });
      if (direction === 0) seek(units[first]?.seconds ?? 0);
      else if (direction < 0) {
        if (previous) seek(previous.seconds);
        else active?.goToPrevious();
      } else if (next >= 0) seek(units[next].seconds);
      else active?.goToNext();
    };
    const label = finished
      ? "Read Again"
      : playing
        ? "Pause"
        : active || local
          ? "Play"
          : selectedText?.trim()
            ? "Play Selection"
            : "Play from Cursor";
    const readingStatus = (): string => {
      if (error) return "Audio unavailable. Check your provider settings.";
      if (finished) return "Finished";
      if (loading || (playing && start == null && active))
        return "Loading audio…";
      if (silent && !timed) return "No readable text in this selection.";
      return "";
    };
    const status = readingStatus();
    const multipleSections = !!chunks && chunks.length > 1;
    const canNavigate = timed || multipleSections;
    const passage = active || silent ? text : preview;
    const showModes = timed || (!silent && focusEnabled);
    const previewUnit = React.useMemo(() => {
      if (!showModes || !passage) return;
      const available = timed
        ? units
        : readingUnits(passage, silentTimeline(passage).words, mode);
      return available[done ? available.length - 1 : 0];
    }, [timed, showModes, passage, mode, units, done]);
    const displayed = done ? previewUnit : (unit ?? previewUnit);
    const highlight = orp && (done || !!unit);
    const currentText = displayed
      ? passage.slice(displayed.start, displayed.end).trimEnd()
      : "";
    const context =
      mode === "Sentence" && displayed && (unit || done) ? (
        <span dir="auto">
          {text.slice(displayed.sentence, displayed.start)}
          <mark>
            {highlight ? <OrpText text={currentText} /> : currentText}
          </mark>
          {text.slice(displayed.start, displayed.end).match(/\s+$/u)?.[0]}
          {text.slice(displayed.end, displayed.sentenceEnd)}
        </span>
      ) : null;
    const contextRef = React.useRef<HTMLDivElement>(null);
    React.useLayoutEffect(() => {
      const area = contextRef.current;
      const mark = area?.querySelector("mark");
      if (!area || !mark || area.scrollHeight <= area.clientHeight) return;
      const top = mark.offsetTop - area.scrollTop;
      if (top < 0 || top + mark.offsetHeight > area.clientHeight)
        area.scrollTop = mark.offsetTop - area.clientHeight / 3;
    }, [unit, displayed, mode]);
    const noun = timed ? "sentence" : "section";
    return (
      <section
        aria-labelledby={headingId}
        className="tts-focus-inner"
        data-idle={(!active && !silent && !preview.trim()) || undefined}
        ref={root}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            close();
            return;
          }
          if ((event.target as HTMLElement).closest("select,input")) return;
          if (event.key === " " && event.target === event.currentTarget) {
            event.preventDefault();
            toggle();
          }
          if (
            !playing &&
            unit &&
            ["ArrowLeft", "ArrowRight"].includes(event.key)
          ) {
            event.preventDefault();
            seek(
              units[
                Math.max(
                  0,
                  Math.min(
                    units.length - 1,
                    index + (event.key === "ArrowLeft" ? -1 : 1),
                  ),
                )
              ].seconds,
            );
          }
        }}
        tabIndex={-1}
      >
        <header>
          <h2 id={headingId}>Focus Reader</h2>
          {showModes && (
            <div role="group" aria-label="Presentation">
              {(["Word", "Phrase", "Sentence"] as Mode[]).map((choice) => (
                <button
                  key={choice}
                  aria-pressed={mode === choice}
                  onClick={() =>
                    void settings.updateSettings({ focusMode: choice })
                  }
                >
                  {choice}
                </button>
              ))}
              <button
                className="tts-focus-orp-toggle"
                aria-label="ORP highlighting"
                title="Highlight one letter at the optimal recognition point (ORP)"
                aria-pressed={orp}
                onClick={() => void settings.updateSettings({ focusOrp: !orp })}
              >
                ORP
              </button>
            </div>
          )}
          {local ? (
            <select
              aria-label="Words per minute"
              value={wpm}
              onChange={(e) =>
                void settings.updateSettings({
                  focusWpm: Number(e.target.value),
                })
              }
            >
              {[100, 150, 180, 220, 250, 300, 350, 400, 500].map((n) => (
                <option key={n} value={n}>
                  {n} wpm
                </option>
              ))}
            </select>
          ) : (
            <select
              aria-label="Playback speed"
              value={settings.settings.playbackSpeed}
              onChange={(e) => settings.setSpeed(Number(e.target.value))}
            >
              {PLAYBACK_SPEEDS.map((n) => (
                <option value={n} key={n}>
                  {n}×
                </option>
              ))}
            </select>
          )}
          <button aria-label="Close Focus Reader" onClick={close}>
            <X />
          </button>
        </header>
        <div className="tts-focus-reading" aria-live="off">
          <ReaderLocation
            note={active ? active.audio.note : note}
            raw={active ? chunk?.rawText : (selection ?? selectedText)}
            start={chunk?.start}
            text={passage}
            position={displayed?.start ?? 0}
          />

          {displayed && mode !== "Sentence" ? (
            <div className="tts-focus-stage">
              <span dir="auto">
                {highlight ? (
                  <OrpText text={currentText.trimStart()} align />
                ) : (
                  currentText.trimStart()
                )}
              </span>
            </div>
          ) : (
            <div
              key={chunk?.start}
              data-prose={(!previewUnit && passage.length > 150) || undefined}
              ref={contextRef}
              className="tts-focus-passage"
              dir="auto"
            >
              {context ??
                (previewUnit
                  ? passage.slice(0, previewUnit.sentenceEnd)
                  : passage.trim() ||
                    (!active && !silent
                      ? "Play from your current position to follow along."
                      : ""))}
            </div>
          )}
        </div>
        <div className="tts-focus-status">
          <span role="status">{status}</span>
          {!status &&
            (local && timed ? (
              <span>
                {Math.max(1, index + 1)} / {units.length}
              </span>
            ) : active && multipleSections ? (
              <span>
                Section {active.position + 1} / {chunks.length}
              </span>
            ) : null)}
        </div>
        <nav aria-label="Reading controls">
          {canNavigate && (
            <button
              title={"Previous " + noun}
              aria-label={"Previous " + noun}
              disabled={!previous && !(active && active.position > 0)}
              onClick={() => navigate(-1)}
            >
              <ChevronLeft />
            </button>
          )}
          {(active || local) && !finished && (
            <button
              title={"Replay " + noun}
              aria-label={"Replay " + noun}
              disabled={(!local && start == null) || (silent && !timed)}
              onClick={() => navigate(0)}
            >
              <RotateCcw />
            </button>
          )}
          <button
            className="tts-focus-play"
            disabled={local ? !timed : !active && !onPlaySelection}
            onClick={toggle}
          >
            {playing ? <Pause /> : <Play />}
            {label}
          </button>
          {canNavigate && (
            <button
              title={"Next " + noun}
              aria-label={"Next " + noun}
              disabled={
                finished ||
                (next < 0 &&
                  !(active && chunks && active.position < chunks.length - 1))
              }
              onClick={() => navigate(1)}
            >
              <ChevronRight />
            </button>
          )}
        </nav>
        {!silent && selectedText?.trim() && (
          <button
            className="tts-focus-silent"
            onClick={() => {
              root.current?.focus({ preventScroll: true });
              active?.pause();
              setSelection(selectedText);
            }}
          >
            Read selection silently
          </button>
        )}
      </section>
    );
  },
);

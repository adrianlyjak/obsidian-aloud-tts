import { observer } from "mobx-react-lite";
import * as React from "react";
import { createRoot, Root } from "react-dom/client";
import { setIcon } from "obsidian";
import {
  AudioSink,
  AudioStore,
  createTTSActions,
  TTSPluginSettingsStore,
} from "open-tts";
import { AudioVisualizer, Spinner } from "@open-tts/ui";
import { ObsidianBridge } from "../ObsidianBridge";
import { isMobilePhone } from "../TTSEditorAction";

type SinkWithElement = AudioSink & { audioElement?: HTMLAudioElement };

export class MobilePlaybackPillHost {
  private container: HTMLElement;
  private root: Root;

  constructor(
    player: AudioStore,
    settings: TTSPluginSettingsStore,
    sink: AudioSink,
    bridge: ObsidianBridge,
    onOpenMenu: () => void,
  ) {
    this.container = document.createElement("div");
    this.container.classList.add("tts-mobile-pill-host");
    document.body.appendChild(this.container);

    this.root = createRoot(this.container);
    this.root.render(
      <MobilePlaybackPillView
        player={player}
        settings={settings}
        bridge={bridge}
        audioElement={(sink as SinkWithElement).audioElement}
        onOpenMenu={onOpenMenu}
      />,
    );
  }

  destroy(): void {
    this.root.unmount();
    this.container.remove();
  }
}

export interface MobilePlaybackPillViewProps {
  player: AudioStore;
  settings: TTSPluginSettingsStore;
  bridge: ObsidianBridge;
  audioElement?: HTMLAudioElement;
  onOpenMenu: () => void;
}

const PAUSED_BAR_HEIGHTS = [30, 55, 80, 65, 45, 25];

export const MobilePlaybackPillView = observer(
  ({
    player,
    settings,
    bridge,
    audioElement,
    onOpenMenu,
  }: MobilePlaybackPillViewProps): React.ReactNode => {
    const [, setViewportWidth] = React.useState(() => window.innerWidth);

    React.useEffect(() => {
      const handleResize = (): void => setViewportWidth(window.innerWidth);
      window.addEventListener("resize", handleResize);
      return () => window.removeEventListener("resize", handleResize);
    }, []);

    const actions = React.useMemo(
      () => createTTSActions(player, settings, bridge),
      [player, settings, bridge],
    );

    const active = player.activeText;
    if (!isMobilePhone(bridge) || !active) {
      return null;
    }

    const isPlaying = active.isPlaying;
    const isLoading = active.isLoading;
    const error = active.error;
    const currentChunk = active.currentChunk;
    const decodedAudio = currentChunk?.decodedAudio;
    const timelineStart = currentChunk?.timelineStartSeconds;

    const showVisualizer =
      !error &&
      !isLoading &&
      isPlaying &&
      !!audioElement &&
      !!decodedAudio &&
      timelineStart != null;

    return (
      <div
        className={`tts-mobile-pill${isPlaying ? " is-playing" : ""}${error ? " has-error" : ""}`}
        role="region"
        aria-label="Aloud playback"
      >
        <button
          type="button"
          className="tts-mobile-pill-toggle"
          aria-label={isPlaying ? "Pause playback" : "Resume playback"}
          onClick={(evt) => {
            evt.stopPropagation();
            actions.playPause();
          }}
        >
          <PillIcon icon={isPlaying ? "pause" : "play"} />
        </button>

        <button
          type="button"
          className="tts-mobile-pill-status"
          aria-label="Open playback controls"
          onClick={(evt) => {
            evt.stopPropagation();
            onOpenMenu();
          }}
        >
          {error ? (
            <span className="tts-mobile-pill-error" title={error.message}>
              <PillIcon icon="alert-circle" />
            </span>
          ) : isLoading ? (
            <Spinner className="tts-mobile-pill-loading" delay={150} />
          ) : showVisualizer ? (
            <AudioVisualizer
              audioElement={audioElement}
              decodedAudio={decodedAudio}
              timelineStartSeconds={timelineStart}
              className="tts-mobile-pill-visualizer"
            />
          ) : (
            <span className="tts-mobile-pill-bars-paused" aria-hidden="true">
              {PAUSED_BAR_HEIGHTS.map((height, index) => (
                <span
                  key={index}
                  className="tts-mobile-pill-bar-static"
                  style={{ height: `${height}%` }}
                />
              ))}
            </span>
          )}
        </button>

        <button
          type="button"
          className="tts-mobile-pill-stop"
          aria-label="Stop playback"
          onClick={(evt) => {
            evt.stopPropagation();
            actions.stop();
          }}
        >
          <PillIcon icon="x" />
        </button>
      </div>
    );
  },
);

const PillIcon: React.FC<{ icon: string }> = ({ icon }) => {
  const ref = React.useRef<HTMLSpanElement>(null);

  React.useEffect(() => {
    if (ref.current) {
      setIcon(ref.current, icon);
    }
  }, [icon]);

  return <span ref={ref} className="svg-icon" aria-hidden="true" />;
};

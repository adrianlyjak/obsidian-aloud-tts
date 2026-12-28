import { observer } from "mobx-react-lite";
import * as React from "react";
import { createRoot, Root } from "react-dom/client";
import { setIcon } from "obsidian";
import { ActiveAudioText, AudioSink, AudioStore } from "open-tts";
import { AudioVisualizer, Spinner } from "@open-tts/ui";
import { ObsidianBridge } from "../ObsidianBridge";
import { isMobilePhone } from "../TTSEditorAction";

type SinkWithElement = AudioSink & { audioElement?: HTMLAudioElement };

export class MobilePlaybackButtonHost {
  private container: HTMLElement;
  private root: Root;

  constructor(
    player: AudioStore,
    sink: AudioSink,
    bridge: ObsidianBridge,
    onOpenMenu: () => void,
  ) {
    this.container = document.createElement("div");
    document.body.appendChild(this.container);

    this.root = createRoot(this.container);
    this.root.render(
      <MobilePlaybackButton
        player={player}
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

export interface MobilePlaybackButtonProps {
  player: AudioStore;
  bridge: ObsidianBridge;
  audioElement?: HTMLAudioElement;
  onOpenMenu: () => void;
}

/**
 * Floating phone button that shows playback state and opens the control menu.
 * Obsidian's own `clickable-icon mod-raised` classes give it the same surface
 * as the native header and navbar buttons.
 */
export const MobilePlaybackButton = observer(
  ({
    player,
    bridge,
    audioElement,
    onOpenMenu,
  }: MobilePlaybackButtonProps): React.ReactNode => {
    const [, setViewportWidth] = React.useState(() => window.innerWidth);

    React.useEffect(() => {
      const handleResize = (): void => setViewportWidth(window.innerWidth);
      window.addEventListener("resize", handleResize);
      return () => window.removeEventListener("resize", handleResize);
    }, []);

    const active = player.activeText;
    if (!isMobilePhone(bridge) || !active) {
      return null;
    }

    const { label, indicator } = playbackStatus(active, audioElement);

    return (
      <button
        type="button"
        className={`clickable-icon mod-raised tts-mobile-playback-button${active.error ? " has-error" : ""}`}
        aria-label={`${label}. Open playback controls`}
        onClick={(evt) => {
          evt.stopPropagation();
          onOpenMenu();
        }}
      >
        {indicator}
      </button>
    );
  },
);

function playbackStatus(
  active: ActiveAudioText,
  audioElement?: HTMLAudioElement,
): { label: string; indicator: React.ReactNode } {
  if (active.error) {
    return {
      label: `Playback failed: ${active.error.message}`,
      indicator: <ButtonIcon icon="alert-circle" />,
    };
  }
  if (!active.isPlaying) {
    return { label: "Paused", indicator: <ButtonIcon icon="play" /> };
  }

  const decodedAudio = active.currentChunk?.decodedAudio;
  const timelineStart = active.currentChunk?.timelineStartSeconds;
  if (
    active.isLoading ||
    !audioElement ||
    !decodedAudio ||
    timelineStart == null
  ) {
    return { label: "Loading", indicator: <Spinner delay={150} /> };
  }
  return {
    label: "Playing",
    indicator: (
      <AudioVisualizer
        audioElement={audioElement}
        decodedAudio={decodedAudio}
        timelineStartSeconds={timelineStart}
      />
    ),
  };
}

const ButtonIcon: React.FC<{ icon: string }> = ({ icon }) => {
  const ref = React.useRef<HTMLSpanElement>(null);

  React.useEffect(() => {
    if (ref.current) {
      setIcon(ref.current, icon);
    }
  }, [icon]);

  return <span ref={ref} data-icon={icon} aria-hidden="true" />;
};

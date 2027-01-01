import * as mobx from "mobx";
import * as React from "react";
import { createRoot, Root } from "react-dom/client";
import { App, MarkdownView } from "obsidian";
import { AudioSink, AudioStore, TTSPluginSettingsStore } from "open-tts";
import { PlayerView } from "open-tts/ui";
import { ObsidianBridge } from "../ObsidianBridge";
import { ObsidianTooltipProvider } from "../util/ObsidianTooltipService";
import { SentenceHighlighter } from "./SentenceHighlighter";
import { isReadingView } from "./readingSections";

type SinkWithElement = AudioSink & { audioElement?: HTMLAudioElement };

interface MountedPlayer {
  container: HTMLElement;
  root: Root;
}

/**
 * Reading View support: a player at the top of each reading view, and the
 * spoken sentence highlighted in the rendered note.
 */
export class ReadingViewSupport {
  private players = new Map<MarkdownView, MountedPlayer>();
  private highlighter: SentenceHighlighter;
  private stopHighlighting: () => void;
  /** bumped on layout, leaf, and file changes so players re-check whether to show */
  private layoutVersion = mobx.observable.box(0);

  constructor(
    private app: App,
    private player: AudioStore,
    private settings: TTSPluginSettingsStore,
    private sink: AudioSink,
    private bridge: ObsidianBridge,
  ) {
    this.highlighter = new SentenceHighlighter(player);
    this.stopHighlighting = mobx.autorun(() => {
      this.layoutVersion.get();
      const chunk = this.player.activeText?.currentChunk ?? null;
      const view = this.activeReadingView();
      this.highlighter.show(
        view && this.isPlayingFrom(view) ? view : null,
        // its audio has started
        chunk?.timelineStartSeconds === undefined ? null : chunk,
      );
    });
    this.app.workspace.on("layout-change", this.onLayoutChange);
    this.app.workspace.on("active-leaf-change", this.onLayoutChange);
    this.app.workspace.on("file-open", this.onLayoutChange);
    this.onLayoutChange();
  }

  destroy(): void {
    this.stopHighlighting();
    this.app.workspace.off("layout-change", this.onLayoutChange);
    this.app.workspace.off("active-leaf-change", this.onLayoutChange);
    this.app.workspace.off("file-open", this.onLayoutChange);
    this.highlighter.clear();
    for (const { container, root } of this.players.values()) {
      root.unmount();
      container.remove();
    }
    this.players.clear();
  }

  private activeReadingView(): MarkdownView | null {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    return isReadingView(view) ? view : null;
  }

  /** Whether the playing text came from this view's note */
  private isPlayingFrom(view: MarkdownView): boolean {
    const { file } = view;
    return (
      !!file &&
      this.player.activeText?.audio.filename === `${file.path}/${file.name}`
    );
  }

  private onLayoutChange = (): void => {
    const views = new Set(
      this.app.workspace
        .getLeavesOfType("markdown")
        .map((leaf) => leaf.view)
        .filter((view): view is MarkdownView => view instanceof MarkdownView),
    );
    for (const [view, mounted] of this.players) {
      if (!views.has(view) || !mounted.container.isConnected) {
        mounted.root.unmount();
        mounted.container.remove();
        this.players.delete(view);
      }
    }
    for (const view of views) {
      if (!this.players.has(view)) {
        this.mountPlayer(view);
      }
    }
    mobx.runInAction(() =>
      this.layoutVersion.set(this.layoutVersion.get() + 1),
    );
  };

  private shouldShow(view: MarkdownView): boolean {
    this.layoutVersion.get();
    const isActive =
      isReadingView(view) &&
      this.app.workspace.getActiveViewOfType(MarkdownView) === view;
    const hasText = !!this.player.activeText && this.isPlayingFrom(view);
    switch (this.settings.settings.showPlayerView) {
      case "always":
        return isActive;
      case "never":
        return false;
      case "always-mobile":
        return this.bridge.isMobile() ? isActive : isActive && hasText;
      case "playing":
        return isActive && hasText;
    }
  }

  private mountPlayer(view: MarkdownView): void {
    const readingEl = view.previewMode.containerEl;
    const container = readingEl.createDiv({
      cls: ["tts-toolbar", "tts-reading-toolbar"],
    });
    readingEl.prepend(container);
    const root = createRoot(container);
    root.render(
      React.createElement(ObsidianTooltipProvider, {
        children: React.createElement(PlayerView, {
          player: this.player,
          settings: this.settings,
          sink: this.sink,
          shouldShow: () => this.shouldShow(view),
          isMobilePhone: () =>
            this.bridge.isMobile() && window.innerWidth < 600,
          audioElement: (this.sink as SinkWithElement).audioElement,
          onOpenSettings: () => this.bridge.openSettings(),
          onPlaySelection: () => this.bridge.playSelection(),
          onSaveDocumentAudio: () => {
            this.bridge.saveDocumentAudio().catch((ex) => {
              console.error("Couldn't save document audio!", ex);
            });
          },
        }),
      }),
    );
    this.players.set(view, { container, root });
  }
}

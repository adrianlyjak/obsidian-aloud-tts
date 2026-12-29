import { EditorState, Extension } from "@codemirror/state";
import { EditorView, Panel, showPanel } from "@codemirror/view";
import { editorEditorField, editorInfoField } from "obsidian";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { AudioSink, AudioStore, TTSPluginSettingsStore } from "open-tts";
import {
  createDOM,
  destroyDOM,
  createLoadingSpinnerExtension,
  createTTSHighlightExtension,
  createWordHighlightExtension,
  createEmbedHighlightExtension,
  isEmbedScrolledByHighlighter,
  ObsidianLoadingWidgetFactory,
  PlayerView,
} from "@open-tts/ui";
import { ObsidianBridge } from "./ObsidianBridge";
import { ObsidianTooltipProvider } from "./util/ObsidianTooltipService";

type SinkWithElement = AudioSink & { audioElement?: HTMLAudioElement };

function isMobilePhone(obsidian: ObsidianBridge): boolean {
  return obsidian.isMobile() && window.innerWidth < 600;
}

function shouldShowPlayerView(
  editor: EditorView,
  player: AudioStore,
  settings: TTSPluginSettingsStore,
  obsidian: ObsidianBridge,
): boolean {
  const hasText = !!player.activeText;
  const isActiveEditor =
    editor === obsidian.activeEditor || obsidian.detachedAudio;
  const isFocusedEditor = obsidian.focusedEditor === editor;
  switch (settings.settings.showPlayerView) {
    case "always":
      return isFocusedEditor || isActiveEditor;
    case "never":
      return false;
    case "always-mobile":
      return obsidian.isMobile()
        ? isFocusedEditor || isActiveEditor
        : isActiveEditor && hasText;
    case "playing":
      return isActiveEditor && hasText;
  }
}

function getSelectedText(editor: EditorView): string {
  const selection = editor.state.selection.main;
  if (selection.from === selection.to) {
    return "";
  }
  return editor.state.doc.sliceString(selection.from, selection.to);
}

function playerPanel(
  editor: EditorView,
  player: AudioStore,
  settings: TTSPluginSettingsStore,
  sink: AudioSink,
  obsidian: ObsidianBridge,
): Panel {
  const dom = document.createElement("div");
  dom.classList.add("tts-toolbar");
  // A hover popover's editor closes on any click whose target isn't inside it.
  // Buttons here re-render on click (pause becomes resume), which detaches the
  // target before the click reaches the window. Obsidian skips clicks that are
  // already handled, and none of the toolbar's clicks need a default action.
  dom.addEventListener("click", (event) => event.preventDefault());
  const root = createRoot(dom);
  root.render(
    React.createElement(ObsidianTooltipProvider, {
      children: React.createElement(PlayerView, {
        player,
        settings,
        sink,
        shouldShow: () =>
          shouldShowPlayerView(editor, player, settings, obsidian),
        isMobilePhone: () => isMobilePhone(obsidian),
        audioElement: (sink as SinkWithElement).audioElement,
        onOpenSettings: () => obsidian.openSettings(),
        onPlaySelection: () => obsidian.playSelection(),
        onExportSelectionAudio: () => {
          const text = getSelectedText(editor);
          if (!text.trim()) {
            return;
          }
          obsidian.exportAudio(text, false).catch((ex) => {
            console.error("Couldn't export selection audio!", ex);
          });
        },
        canExportSelectionAudio: () => !!getSelectedText(editor).trim(),
        onSaveDocumentAudio: () => {
          obsidian.saveDocumentAudio().catch((ex) => {
            console.error("Couldn't save document audio!", ex);
          });
        },
      }),
    }),
  );
  return {
    dom,
    top: true,
    update() {},
  };
}

/**
 * Obsidian renders each Live Preview table cell as its own nested EditorView,
 * and registered editor extensions run there too. A nested editor's
 * editorInfoField points at the note, whose editor is the outer view.
 */
export function isNestedEditor(state: EditorState): boolean {
  const self = state.field(editorEditorField, false);
  const note = state.field(editorInfoField, false);
  const owner = (note?.editor as unknown as { cm?: EditorView } | undefined)
    ?.cm;
  return !!self && !!owner && self !== owner;
}

const obsidianTheme = EditorView.theme({
  ".cm-panels-top": {
    borderBottom: `1px solid var(--background-modifier-border)`,
  },
  // Every editor gets the toolbar panel, but it renders nothing while the player
  // is hidden. Without this, popovers, table cells, and other embedded editors
  // show a stray divider line under their top edge.
  ".cm-panels-top:has(> .tts-toolbar:only-child:empty)": {
    borderBottom: "none",
  },
  ".tts-cm-playing-before, .tts-cm-playing-after": {
    backgroundColor: "rgba(var(--color-purple-rgb), 0.2)",
  },
  ".tts-cm-playing-now": {
    backgroundColor: "rgba(var(--color-purple-rgb), 0.4)",
  },
});

export function TTSCodeMirror(
  player: AudioStore,
  settings: TTSPluginSettingsStore,
  sink: AudioSink,
  obsidian: ObsidianBridge,
): Extension {
  const loadingWidgetFactory = new ObsidianLoadingWidgetFactory(
    createDOM,
    destroyDOM,
  );
  // One stable constructor, so recomputing the panel facet doesn't rebuild it
  const createPanel = (editorView: EditorView): Panel =>
    playerPanel(editorView, player, settings, sink, obsidian);

  return [
    createTTSHighlightExtension(
      player,
      obsidian,
      settings.settings,
      obsidianTheme,
      ({ from, to }) => {
        const obsidianEditor = obsidian.activeObsidianEditor;
        if (!obsidianEditor) {
          return;
        }
        // scrolling to the whole embed would fight scrolling to its sentence
        const editorView = obsidian.activeEditor;
        if (editorView && isEmbedScrolledByHighlighter(editorView, player)) {
          return;
        }
        const fromPos = obsidianEditor.offsetToPos(from);
        const toPos = obsidianEditor.offsetToPos(to);
        player.markProgrammaticScroll();
        obsidianEditor.scrollIntoView({ from: fromPos, to: toPos }, true);
      },
    ),
    createWordHighlightExtension(
      player,
      sink,
      settings.settings,
      () => obsidian.activeEditor,
    ),
    createEmbedHighlightExtension(
      player,
      sink,
      settings.settings,
      () => obsidian.activeEditor,
    ),
    showPanel.compute([editorEditorField, editorInfoField], (state) =>
      isNestedEditor(state) ? null : createPanel,
    ),
    createLoadingSpinnerExtension(loadingWidgetFactory),
  ];
}

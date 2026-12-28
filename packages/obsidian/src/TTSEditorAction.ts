import { MarkdownView, Plugin, WorkspaceLeaf } from "obsidian";
import type { ItemView } from "obsidian";
import * as React from "react";
import { createRoot, Root } from "react-dom/client";
import { autorun } from "mobx";
import { AudioStore } from "open-tts";
import { TTSPluginSettingsStore } from "open-tts";
import { ObsidianBridge } from "./ObsidianBridge";
import { TTSActions, createTTSActions } from "open-tts";
import { TTSControlMenuContent } from "./components/TTSControlMenu";

const EDITOR_ACTION_ATTR = "data-aloud-action";

/**
 * Manages the editor action button. It always shows Obsidian's own
 * audio-lines icon: on phones with Obsidian's native interface (1.16+), the
 * native header redraws the button from that icon's name.
 *
 * Behavior differs by platform:
 * - Desktop/tablets: click always plays selection
 * - Mobile phones: click plays when idle, shows the control menu when active
 */
export class TTSEditorAction {
  private actions: TTSActions;
  private menuRoot: Root | null = null;
  private menuContainer: HTMLElement | null = null;

  constructor(
    private plugin: Plugin,
    private player: AudioStore,
    private settings: TTSPluginSettingsStore,
    private bridge: ObsidianBridge,
  ) {
    this.actions = createTTSActions(player, settings, bridge);
  }

  private get isMobilePhone(): boolean {
    return isMobilePhone(this.bridge);
  }

  /**
   * Register the editor action button handlers.
   * Should be called during plugin onload().
   */
  register(): void {
    // Add to newly opened leaves
    this.plugin.registerEvent(
      this.plugin.app.workspace.on("active-leaf-change", (leaf) => {
        if (this.settings.settings.showEditorActionButton) {
          this.addToLeaf(leaf);
        }
      }),
    );

    // React to setting changes
    const settingDisposer = autorun(() => {
      const show = this.settings.settings.showEditorActionButton;
      if (show) {
        this.plugin.app.workspace.iterateAllLeaves((leaf) => {
          this.addToLeaf(leaf);
        });
      } else {
        this.removeAllButtons();
      }
    });
    this.plugin.register(() => settingDisposer());

    // Add to all existing leaves (autorun above handles the initial add,
    // but we still need the event handlers registered first)
  }

  /**
   * Clean up all action buttons.
   * Should be called during plugin onunload().
   */
  destroy(): void {
    this.closeMenu();
  }

  private removeAllButtons(): void {
    this.closeMenu();
    document
      .querySelectorAll(`[${EDITOR_ACTION_ATTR}="1"]`)
      .forEach((el) => el.remove());
  }

  private addToLeaf(leaf: WorkspaceLeaf | null): void {
    const view = leaf?.view;
    if (!canHostAction(view)) return;

    // Prevent duplicates (leaf can be re-used)
    const container = view.containerEl as HTMLElement;
    const existing = container.querySelector(`[${EDITOR_ACTION_ATTR}="1"]`);
    if (existing) {
      existing.remove();
    }

    // Create action button
    const action = view.addAction("audio-lines", "Aloud TTS", (evt) => {
      this.handleClick(evt);
    });
    action.setAttr(EDITOR_ACTION_ATTR, "1");
  }

  private handleClick(evt: MouseEvent): void {
    // Stop propagation to prevent immediate close of menu
    evt.stopPropagation();
    evt.preventDefault();

    // Desktop/tablets: always just play selection (like old ribbon icon)
    if (!this.isMobilePhone) {
      this.actions.playSelection();
      return;
    }

    // Mobile phones: play if idle, show menu if active
    if (!this.player.activeText) {
      this.actions.playSelection();
      return;
    }

    // If playing, show control menu
    this.openMenu();
  }

  openMenu(): void {
    // Close any existing menu
    this.closeMenu();

    // Create backdrop like Obsidian does
    const backdrop = document.createElement("div");
    backdrop.addClass("suggestion-bg");
    backdrop.style.opacity = "0.85";
    backdrop.addEventListener("click", () => this.closeMenu());
    document.body.appendChild(backdrop);

    // Create the menu container - no positioning, let Obsidian CSS handle it.
    // Recent Obsidian versions only place phone menus on screen as a bottom
    // sheet when they carry mod-sheet, as Obsidian's own menus do.
    this.menuContainer = document.createElement("div");
    this.menuContainer.addClass("menu", "mod-sheet");
    document.body.appendChild(this.menuContainer);

    // Store backdrop for cleanup
    (this.menuContainer as any)._backdrop = backdrop;

    // Mount the React menu content (without outer .menu wrapper since container already has it)
    this.menuRoot = createRoot(this.menuContainer);
    this.menuRoot.render(
      React.createElement(TTSControlMenuContent, {
        actions: this.actions,
        player: this.player,
        settings: this.settings,
        onClose: () => this.closeMenu(),
      }),
    );
  }

  private closeMenu(): void {
    if (this.menuRoot) {
      this.menuRoot.unmount();
      this.menuRoot = null;
    }
    if (this.menuContainer) {
      // Remove backdrop if it exists
      const backdrop = (this.menuContainer as any)._backdrop as HTMLElement;
      backdrop?.remove();
      this.menuContainer.remove();
      this.menuContainer = null;
    }
  }
}

/**
 * Notes and PDFs get the action. PDFs play through the status bar player,
 * which phones and tablets don't show, so this is their only control there.
 */
function canHostAction(view: unknown): view is ItemView {
  return (
    view instanceof MarkdownView ||
    (typeof (view as ItemView | undefined)?.getViewType === "function" &&
      (view as ItemView).getViewType() === "pdf")
  );
}

/**
 * Check if the current device is a mobile phone (not tablet).
 * Mobile phone is detected when BOTH conditions are true:
 * - app.isMobile === true
 * - window.innerWidth < 600
 */
export function isMobilePhone(bridge: ObsidianBridge): boolean {
  return bridge.isMobile() && window.innerWidth < 600;
}

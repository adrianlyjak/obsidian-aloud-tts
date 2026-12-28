import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import * as React from "react";
import { observable } from "mobx";
import {
  AudioStore,
  TTSActions,
  TTSErrorInfo,
  TTSPluginSettingsStore,
} from "open-tts";
import { TTSControlMenuContent } from "./TTSControlMenu";

function renderMenu(error?: TTSErrorInfo): void {
  render(
    <TTSControlMenuContent
      actions={{ autoscrollEnabled: () => true } as unknown as TTSActions}
      player={
        observable(
          { activeText: { isPlaying: true, error } },
          {},
          { deep: false },
        ) as unknown as AudioStore
      }
      settings={
        {
          settings: { playbackSpeed: 1 },
        } as unknown as TTSPluginSettingsStore
      }
      onClose={vi.fn()}
    />,
  );
}

function httpError(code: number, message: string): TTSErrorInfo {
  return new TTSErrorInfo(
    `HTTP ${code} error`,
    { error: { message, type: "error", code: "error", param: undefined } },
    code,
  );
}

describe("TTSControlMenuContent", () => {
  it("shows no error row during normal playback", () => {
    renderMenu();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("explains why playback failed", () => {
    renderMenu(httpError(429, "You exceeded your current quota."));
    expect(screen.getByRole("alert").textContent).toBe(
      "Request failed 'HTTP 429 error'You exceeded your current quota.",
    );
  });

  it("does not repeat a 401 message, which can contain part of the key", () => {
    renderMenu(httpError(401, "Incorrect API key provided: sk-abc***xyz"));
    expect(screen.getByRole("alert").textContent).toBe(
      "Request failed 'HTTP 401 error'Please check your API key.",
    );
  });
});

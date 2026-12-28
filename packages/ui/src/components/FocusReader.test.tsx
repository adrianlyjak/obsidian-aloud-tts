import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi } from "vitest";
import * as React from "react";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { FocusReader } from "./FocusReader";
import {
  audioTimeline,
  readingUnits,
  silentTimeline,
  unitIndex,
} from "./focusTimeline";
import {
  createTestAudioStore,
  createMockDecodedAudioData,
  createTestSettingsStore,
  FakeAudioSink,
} from "./test-utils";

describe("Focus Reader", () => {
  it("offers modes immediately when enabling ElevenLabs timing and honors the choice on audio-only playback", async () => {
    const player = createTestAudioStore();
    const settings = await createTestSettingsStore();
    const sink = new FakeAudioSink();
    const { unmount } = render(
      <FocusReader
        player={player}
        settings={settings}
        sink={sink}
        close={vi.fn()}
      />,
    );
    await act(() =>
      settings.updateModelSpecificSettings("elevenlabs", {
        elevenlabs_wordTimings: true,
      }),
    );
    const button = (name: string): HTMLElement =>
      screen.getByRole("button", { name });
    expect(button("Phrase")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(button("Word"));
    const text = "A forest keeps its time.";
    await act(async () => {
      const track = await player.startPlayer({
        filename: "Forest.md",
        text,
        start: 0,
        end: text.length,
      });
      track.pause();
      track.currentChunk?.setDecodedAudioData(
        createMockDecodedAudioData(),
        0,
        0,
      );
    });
    const reader = screen.getByRole("region", { name: "Focus Reader" });
    expect(screen.getByText("A")).toBeVisible();
    expect(reader).not.toHaveTextContent("forest");
    fireEvent.click(button("Phrase"));
    expect(screen.getByText("A forest")).toBeVisible();
    expect(reader).not.toHaveTextContent("keeps its time");
    fireEvent.click(button("Sentence"));
    expect(reader).toHaveTextContent(text);
    expect(screen.getByText("A", { selector: "mark" })).toBeVisible();
    unmount();
    player.destroy();
  });

  it("uses media onsets first and scales estimates to the current section only when enabled", () => {
    const marks = [
      { start: 0, end: 2, seconds: 0.1 },
      { start: 3, end: 5, seconds: 0.4 },
    ];
    expect(audioTimeline("go go", marks, 4, true)).toEqual(marks);
    expect(audioTimeline("go go", undefined, 4, true)[1].seconds).toBe(2);
    expect(audioTimeline("go go", undefined, 4, false)).toEqual([]);
    expect(audioTimeline("go go", marks, undefined, true)).toEqual([]);
  });

  it("keeps the passage and playback controls usable without word marks", async () => {
    const player = createTestAudioStore();
    const settings = await createTestSettingsStore();
    const text = "The path winds through the woods.";
    const track = await player.startPlayer({
      filename: "Forest.md",
      text,
      start: 0,
      end: text.length,
    });
    track.pause();
    const { unmount } = render(
      <FocusReader
        player={player}
        settings={settings}
        sink={new FakeAudioSink()}
        close={vi.fn()}
      />,
    );
    expect(screen.getByText(text)).toBeVisible();
    expect(screen.queryByText(/word timing|unavailable/i)).toBeNull();
    expect(screen.queryByRole("group", { name: "Presentation" })).toBeNull();
    expect(screen.queryByText(/Section 1/)).toBeNull();
    expect(
      screen.getByRole("combobox", { name: "Playback speed" }),
    ).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(screen.getByRole("button", { name: "Pause" })).toBeEnabled();
    unmount();
    player.destroy();
  });

  it("shows the selection's parent headings and replaces siblings when navigating", async () => {
    const player = createTestAudioStore();
    const prefix = "# Ecology\n## Woodland\n#### Habitats\n";
    const selection =
      "A **fallen** [tree](https://example.org) shelters life.\n## Meadows\nTall grass.";
    const getNote = () => ({
      name: "Forest",
      start: prefix.length,
      headings: [
        { level: 1, title: "Ecology", offset: 0 },
        { level: 2, title: "Woodland", offset: prefix.indexOf("## Woodland") },
        {
          level: 4,
          title: "Habitats",
          offset: prefix.indexOf("#### Habitats"),
        },
        {
          level: 2,
          title: "Meadows",
          offset: prefix.length + selection.indexOf("## Meadows"),
        },
      ],
    });
    render(
      <FocusReader
        player={player}
        settings={await createTestSettingsStore()}
        sink={new FakeAudioSink()}
        selection={selection}
        getNote={getNote}
        close={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Focus Reader", level: 2 }),
    ).toBeVisible();
    expect(screen.queryByText("Read Full Passage")).toBeNull();
    const trail = screen.getByRole("list", { name: "Reading location" });
    const initial = "Forest › H1 Ecology › H2 Woodland › H4 Habitats";
    expect(trail).toHaveAttribute("title", initial);
    fireEvent.click(screen.getByRole("button", { name: "Next sentence" }));
    expect(trail).toHaveAttribute("title", "Forest › H1 Ecology › H2 Meadows");
    fireEvent.click(screen.getByRole("button", { name: "Previous sentence" }));
    expect(trail).toHaveAttribute("title", initial);
    player.destroy();
  });

  it("groups silent words, respects punctuation and navigates without synthesis", async () => {
    const player = createTestAudioStore();
    const settings = await createTestSettingsStore();
    const close = vi.fn();
    const onPlaySelection = vi.fn();
    render(
      <FocusReader
        player={player}
        settings={settings}
        sink={new FakeAudioSink()}
        selection="A forest keeps its time. Beneath the canopy, a tree falls."
        close={close}
        onPlaySelection={onPlaySelection}
      />,
    );
    const click = (name: string): void => {
      fireEvent.click(screen.getByRole("button", { name }));
    };
    expect(screen.getByText("A forest")).toBeVisible();
    click("Next sentence");
    expect(screen.getByText("Beneath the canopy,")).toBeVisible();
    click("Word");
    const word = screen.getByText("Beneath");
    expect(screen.queryByText(/a tree falls/)).toBeNull();
    fireEvent.keyDown(word, { key: "ArrowRight" });
    expect(screen.getByText("the")).toBeVisible();
    click("Replay sentence");
    expect(screen.getByText("Beneath")).toBeVisible();
    click("Sentence");
    expect(screen.getByText(/a tree falls/)).toBeVisible();
    click("Previous sentence");
    expect(screen.getByText("A", { selector: "mark" })).toBeVisible();
    click("Close Focus Reader");
    expect(close).toHaveBeenCalledOnce();
    expect(onPlaySelection).not.toHaveBeenCalled();
    player.destroy();
  });
  it("keeps a single optional cue in sync through mode changes and silent seeks", async () => {
    const player = createTestAudioStore();
    const settings = await createTestSettingsStore();
    const selection =
      "A forest keeps its time. Beneath the canopy, birds sing.";
    const { container } = render(
      <FocusReader
        player={player}
        settings={settings}
        sink={new FakeAudioSink()}
        selection={selection}
        close={vi.fn()}
      />,
    );
    const click = (name: string): void => {
      fireEvent.click(screen.getByRole("button", { name }));
    };
    const cue = (): HTMLElement | null =>
      container.querySelector<HTMLElement>(".tts-focus-orp");
    expect(cue()).toBeNull();
    click("ORP highlighting");
    expect(cue()).toHaveTextContent("r");
    expect(settings.settings.focusOrp).toBe(true);
    click("Next sentence");
    expect(cue()).toHaveTextContent("h");
    click("Word");
    expect(cue()).toHaveTextContent("n");
    click("Sentence");
    const reader = screen.getByRole("region", { name: "Focus Reader" });
    expect(reader).toHaveTextContent("Beneath the canopy, birds sing.");
    expect(screen.getByRole("mark")).toContainElement(cue());
    fireEvent.keyDown(reader, { key: "ArrowRight" });
    expect(screen.getByRole("mark")).toHaveTextContent("the");
    expect(cue()).toHaveTextContent("h");
    click("ORP highlighting");
    expect(cue()).toBeNull();
    expect(screen.getByRole("mark")).toHaveTextContent("the");
    player.destroy();
  });

  it("looks up exact media onsets and holds through gaps", () => {
    const units = readingUnits(
      "A. B.",
      [
        { start: 0, end: 1, seconds: 0.15 },
        { start: 3, end: 4, seconds: 1.2 },
      ],
      "Word",
    );
    expect(
      [0, 0.15, 1.19, 1.1999995, 1.2, 3].map((s) => unitIndex(units, s)),
    ).toEqual([-1, 0, 0, 1, 1, 1]);
  });
  it("keeps punctuation and increases dwell at sentence boundaries", () => {
    const text = "مرحبا بكم. Hello world!";
    const { words } = silentTimeline(text);
    expect(words[2].seconds - words[1].seconds).toBeGreaterThan(
      words[1].seconds,
    );
    expect(
      readingUnits(text, words, "Phrase").map((u) =>
        text.slice(u.start, u.end).trim(),
      ),
    ).toEqual(["مرحبا بكم.", "Hello world!"]);
  });
});

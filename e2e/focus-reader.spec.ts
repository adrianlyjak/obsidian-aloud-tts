import { expect, test } from "@playwright/test";
import { Editor } from "./helpers";

test("Focus Reader fills the editor and keeps the start controls together", async ({
  page,
}) => {
  await page.goto("./");
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText("A forest keeps its time.\n".repeat(120));
  await page.keyboard.press("ControlOrMeta+Home");
  await page.getByLabel("Open Focus Reader").click();
  const reader = page.getByRole("region", { name: "Focus Reader" });
  const play = reader.getByRole("button", { name: "Play from Cursor" });
  const prompt = reader.getByText(
    "Play from your current position to follow along.",
  );
  for (const viewport of [
    { width: 1400, height: 950 },
    { width: 390, height: 560 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(reader.getByLabel("Close Focus Reader")).toBeInViewport({
      ratio: 1,
    });
    await expect(play).toBeInViewport({ ratio: 1 });
    const editor = await page.locator(".cm-editor").boundingBox();
    const message = await prompt.boundingBox();
    const button = await play.boundingBox();
    if (!editor || !message || !button)
      throw new Error("Missing start controls");
    const center = message.y + message.height / 2;
    expect(Math.abs(center - editor.y - editor.height / 2)).toBeLessThan(48);
    expect(button.y - message.y - message.height).toBeLessThan(48);
  }
  await reader.getByLabel("Close Focus Reader").click();
  await expect(page.locator(".cm-scroller")).toBeVisible();
});

test("ORP aligns proportional text, preserves the sentence and releases the guide on overflow", async ({
  page,
}) => {
  await page.goto("./");
  const longWord = "Pneumonoultramicroscopicsilicovolcanoconiosis.";
  await new Editor(page).setText("A forest keeps its time. " + longWord);
  await page.keyboard.press("ControlOrMeta+A");
  await page.getByLabel("Open Focus Reader").click();
  await page.getByText("Read selection silently").click();
  const reader = page.getByRole("region", { name: "Focus Reader" });
  const stage = reader.locator(".tts-focus-stage");
  const cue = reader.locator(".tts-focus-orp");
  const toggle = reader.getByRole("button", { name: "ORP highlighting" });
  const checkCenter = async (letter: string): Promise<void> => {
    await expect(cue).toHaveText(letter);
    await expect
      .poll(async (): Promise<number> => {
        const line = await stage.boundingBox();
        const pivot = await cue.boundingBox();
        if (!line || !pivot) return Infinity;
        return Math.abs(pivot.x + pivot.width / 2 - line.x - line.width / 2);
      })
      .toBeLessThan(0.5);
  };
  await expect(cue).toHaveCount(0);
  await toggle.click();
  await checkCenter("r");
  await reader.getByRole("button", { name: "Word", exact: true }).click();
  await checkCenter("A");
  await page.keyboard.press("ArrowRight");
  await checkCenter("r");
  await reader.getByRole("button", { name: "Sentence", exact: true }).click();
  const active = reader.locator("mark");
  await expect(active).toHaveText("forest");
  const position = await active.boundingBox();
  await toggle.click();
  await expect(cue).toHaveCount(0);
  const plain = await active.boundingBox();
  if (!plain || !position) throw new Error("Missing active word");
  expect(plain.y).toEqual(position.y);
  expect(Math.abs(plain.x - position.x)).toBeLessThan(0.5);
  await toggle.click();
  await reader.getByRole("button", { name: "Word", exact: true }).click();
  await page.setViewportSize({ width: 320, height: 740 });
  await checkCenter("r");
  await reader.getByRole("button", { name: "Next sentence" }).click();
  await expect(stage).toHaveText(longWord);
  await expect(stage).toHaveAttribute("data-unpinned", "");
  expect(await reader.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await reader.getByRole("button", { name: "Previous sentence" }).click();
  await checkCenter("A");
  await expect(stage).not.toHaveAttribute("data-unpinned");
});

test("timed ORP follows media boundaries at 5× and can replay cached audio", async ({
  page,
}) => {
  const text = "Clouds covered the valley.\n\nA forest slowly disappeared.";
  // Silent MPEG-1 Layer III frames at 128 kbps and 48 kHz (24 ms each).
  const frame = Buffer.alloc(384);
  frame.set([0xff, 0xfb, 0x94, 0xc0]);
  const audio = Buffer.concat(Array<Buffer>(334).fill(frame)).toString(
    "base64",
  );
  let requests = 0;
  await page.route("https://api.elevenlabs.io/**", (route) => {
    if (!route.request().url().includes("/with-timestamps"))
      return route.fulfill({ json: { voices: [] } });
    requests++;
    const { text: input }: { text: string } = route.request().postDataJSON();
    const characters = Array.from(input);
    const alignment = {
      characters,
      character_start_times_seconds: characters.map(
        (_, i) => (7.5 * i) / characters.length,
      ),
    };

    return route.fulfill({
      json: { audio_base64: audio, alignment },
    });
  });
  await page.addInitScript((text: string): void => {
    // Exaggerate decoder padding to expose drift in just two sections.
    Object.defineProperty(AudioBuffer.prototype, "duration", {
      get: (): number => 20,
    });
    localStorage.setItem("tts-editor-text", text);
    localStorage.setItem(
      "tts-settings",
      JSON.stringify({
        version: 2,
        modelProvider: "elevenlabs",
        elevenlabs_apiKey: "offline",
        elevenlabs_wordTimings: true,
        elevenlabs_voice: "offline",
        focusMode: "Word",
        focusOrp: true,
        playbackSpeed: 5,
        chunkType: "paragraph",
      }),
    );
  }, text);
  await page.goto("./");
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.getByLabel("Open Focus Reader").click();
  const reader = page.getByRole("region", { name: "Focus Reader" });
  const cue = reader.locator(".tts-focus-orp");
  await expect(cue).toHaveCount(0);
  for (const name of ["Play Selection", "Read Again"]) {
    await reader.getByRole("button", { name, exact: true }).click();
    await expect(
      reader.getByRole("button", { name: "Pause", exact: true }),
    ).toBeVisible();
    await expect(cue).toBeVisible();
    await expect(reader.getByText("Section 2 / 2")).toBeVisible();
    await expect(reader.getByRole("status")).toHaveText("Finished", {
      timeout: 10000,
    });
    await expect(reader.locator(".tts-focus-stage")).toHaveText("disappeared.");
    await expect(cue).toHaveText("p");
  }
  expect(requests).toBe(2);
});

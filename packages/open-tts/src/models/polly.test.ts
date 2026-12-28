import { describe, it, expect, beforeEach, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../player/TTSPluginSettings";
import {
  pollyTextToSpeech,
  pollyCallTextToSpeech,
  listPollyVoices,
} from "./polly";

global.fetch = vi.fn();

describe("AWS Polly Model", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("convertToOptions maps settings correctly", () => {
    const s = {
      ...DEFAULT_SETTINGS,
      polly_accessKeyId: "AKIA...",
      polly_secretAccessKey: "secret",
      polly_region: "us-east-1",
      polly_voiceId: "Joanna",
      polly_engine: "neural" as const,
    };
    const opts = pollyTextToSpeech.convertToOptions(s);
    expect(opts).toMatchObject({
      apiKey: "AKIA...",
      apiUri: "https://polly.us-east-1.amazonaws.com",
      voice: "Joanna",
      model: "neural",
    });
  });

  it("validateConnection returns error without credentials", async () => {
    const s = {
      ...DEFAULT_SETTINGS,
      polly_accessKeyId: "",
      polly_secretAccessKey: "",
    };
    const err = await pollyTextToSpeech.validateConnection(s as any);
    expect(err).toBeTruthy();
  });

  it("listPollyVoices returns mapped voices", async () => {
    const mockJson = {
      Voices: [
        { Id: "Joanna", Name: "Joanna", LanguageName: "US English" },
        { Id: "Matthew", Name: "Matthew", LanguageName: "US English" },
      ],
    };
    vi.mocked(fetch).mockResolvedValue({
      status: 200,
      json: vi.fn().mockResolvedValue(mockJson),
    } as any);

    const voices = await listPollyVoices("id", "secret", "us-east-1");
    expect(voices.length).toBe(2);
    expect(voices[0]).toMatchObject({ id: "Joanna", name: "Joanna" });
  });

  it("only requests additional billable marks for opted-in playback", async () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      polly_voiceId: "Joanna",
      polly_wordTimings: true,
    };
    const opts = pollyTextToSpeech.convertToOptions(settings);
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response("export"))
      .mockResolvedValueOnce(new Response("audio"))
      .mockResolvedValueOnce(
        new Response(
          '{"type":"word","value":"hello","start":0,"end":5,"time":200}',
        ),
      );
    await pollyCallTextToSpeech("hello", opts, settings);
    expect(fetch).toHaveBeenCalledTimes(1);
    const result = await pollyCallTextToSpeech("hello", opts, settings, {
      requestWordTimings: true,
    });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(result.wordTimings?.[0].seconds).toBe(0.2);
  });

  it("call returns audio buffer on success", async () => {
    const buf = new ArrayBuffer(8);
    vi.mocked(fetch).mockResolvedValue({
      status: 200,
      arrayBuffer: vi.fn().mockResolvedValue(buf),
    } as any);
    const s = {
      ...DEFAULT_SETTINGS,
      polly_accessKeyId: "AKIA...",
      polly_secretAccessKey: "secret",
      polly_region: "us-east-1",
      polly_voiceId: "Joanna",
      polly_engine: "neural" as const,
    } as const;
    const opts = pollyTextToSpeech.convertToOptions(s as any);
    const out = await pollyCallTextToSpeech("hello", opts, s as any);
    expect(out.data).toBe(buf);
    expect(out.format).toBe("mp3");
  });
});

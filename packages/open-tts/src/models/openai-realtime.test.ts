import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../player/TTSPluginSettings";
import {
  OPENAI_REALTIME_FLAGSHIP_MODEL,
  OPENAI_REALTIME_TTS_MODEL,
  openAITextToSpeech,
} from "./openai";

type Event = { type: string; [key: string]: unknown };
class MockSocket {
  static current: MockSocket | undefined;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  send = vi.fn<(message: string) => void>();
  close = vi.fn<() => void>();

  constructor(
    public url: string,
    public protocols: string[],
  ) {
    MockSocket.current = this;
  }

  receive(event: Event): void {
    this.onmessage?.(
      new MessageEvent("message", { data: JSON.stringify(event) }),
    );
  }
}

const fetchMock = vi.fn<typeof fetch>();
const settings = {
  ...DEFAULT_SETTINGS,
  openai_ttsModel: OPENAI_REALTIME_TTS_MODEL,
  openai_apiKey: "sk-user-test",
  openai_ttsVoice: "marin",
  openai_ttsInstructions: "Read softly.",
};

function speak(
  signal?: AbortSignal,
  model: string = OPENAI_REALTIME_TTS_MODEL,
): ReturnType<typeof openAITextToSpeech.call> {
  const effectiveSettings = { ...settings, openai_ttsModel: model };
  return openAITextToSpeech.call(
    "Only this paragraph.",
    openAITextToSpeech.convertToOptions(effectiveSettings),
    effectiveSettings,
    { textBefore: "Previous paragraph, not spoken or sent." },
    signal,
  );
}

async function waitForSocket(): Promise<MockSocket> {
  return vi.waitFor(() => {
    if (!MockSocket.current) throw new Error("No socket yet");
    return MockSocket.current;
  });
}

describe("OpenAI Realtime TTS", () => {
  beforeEach(() => {
    MockSocket.current = undefined;
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ value: "ek_test" })),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("WebSocket", MockSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([OPENAI_REALTIME_TTS_MODEL, OPENAI_REALTIME_FLAGSHIP_MODEL])(
    "uses only the ephemeral key on the socket and returns spoken PCM for %s",
    async (model) => {
      const result = speak(undefined, model);
      const socket = await waitForSocket();
      expect(socket.url).toBe(
        `wss://api.openai.com/v1/realtime?model=${model}`,
      );
      expect(socket.protocols).toEqual([
        "realtime",
        "openai-insecure-api-key.ek_test",
      ]);
      const [url, request] = fetchMock.mock.calls[0];
      expect(url).toBe("https://api.openai.com/v1/realtime/client_secrets");
      expect(request?.headers).toMatchObject({
        Authorization: "Bearer sk-user-test",
      });
      expect(request?.redirect).toBe("error");
      expect(JSON.parse(String(request?.body))).toMatchObject({
        session: {
          model,
          instructions: expect.stringContaining("Read softly."),
          output_modalities: ["audio"],
          audio: {
            input: { turn_detection: null },
            output: {
              format: { type: "audio/pcm", rate: 24000 },
              voice: "marin",
            },
          },
        },
      });

      socket.receive({ type: "session.created" });
      expect(
        socket.send.mock.calls.map(([message]) => JSON.parse(message)),
      ).toEqual([
        {
          type: "conversation.item.create",
          item: {
            type: "message",
            role: "user",
            content: [
              {
                type: "input_text",
                text: "<transcript>\nOnly this paragraph.\n</transcript>",
              },
            ],
          },
        },
        { type: "response.create", response: { output_modalities: ["audio"] } },
      ]);

      socket.receive({ type: "response.output_audio.delta", delta: "AQI=" });
      socket.receive({ type: "response.output_audio.delta", delta: "AwQ=" });
      socket.receive({
        type: "response.done",
        response: { status: "completed" },
      });
      const audio = await result;
      expect(audio).toMatchObject({
        format: "pcm",
        pcmMetadata: { sampleRate: 24000, channels: 1, bitDepth: 16 },
      });
      expect([...new Uint8Array(audio.data)]).toEqual([1, 2, 3, 4]);
      expect(socket.close).toHaveBeenCalledOnce();
    },
  );

  it("does not send a socket credential after a token request fails", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 401 }));
    await expect(speak()).rejects.toMatchObject({ httpErrorCode: 401 });
    expect(MockSocket.current).toBeUndefined();
  });

  it("surfaces out-of-credits errors without retrying on HTTP and WebSocket", async () => {
    const quotaError = {
      error: {
        code: "insufficient_quota",
        type: "insufficient_quota",
        message: "You exceeded your current quota.",
      },
    };
    fetchMock.mockResolvedValueOnce(Response.json(quotaError, { status: 429 }));
    await expect(speak()).rejects.toMatchObject({
      httpErrorCode: 429,
      status: "OpenAI account is out of credits",
      isRetryable: false,
    });

    const result = speak();
    const socket = await waitForSocket();
    const done = expect(result).rejects.toMatchObject({
      httpErrorCode: 429,
      status: "OpenAI account is out of credits",
      isRetryable: false,
    });
    socket.receive({ type: "error", error: quotaError.error });
    await done;
    expect(socket.close).toHaveBeenCalledOnce();
  });

  it("rejects a response that would reuse the long-lived key in the socket", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ value: settings.openai_apiKey })),
    );
    await expect(speak()).rejects.toThrow("invalid Realtime client secret");
    expect(MockSocket.current).toBeUndefined();
  });

  it.each([
    [undefined, undefined],
    [
      {
        code: "max_output_tokens",
        type: "incomplete",
        message: "Response reached output token limit.",
      },
      "max_output_tokens",
    ],
  ])(
    "rejects incomplete audio with non-retryable HTTP 422 (error=%j)",
    async (statusError, expectedCode) => {
      const result = speak();
      const socket = await waitForSocket();
      const done = result.catch((e) => e);
      socket.receive({ type: "session.created" });
      socket.receive({ type: "response.output_audio.delta", delta: "AQI=" });
      socket.receive({
        type: "response.done",
        response: {
          status: "incomplete",
          ...(statusError ? { status_details: { error: statusError } } : {}),
        },
      });
      const err = await done;
      expect(err).toMatchObject({
        name: "TTSErrorInfo",
        httpErrorCode: 422,
        isRetryable: false,
      });
      expect(err.ttsErrorCode()).toBe(expectedCode);
      if (statusError) {
        expect(err.ttsJsonMessage()).toBe(statusError.message);
      }
      expect(socket.close).toHaveBeenCalledOnce();
    },
  );

  it("closes the socket when playback is cancelled", async () => {
    const controller = new AbortController();
    const result = speak(controller.signal);
    const socket = await waitForSocket();
    const done = expect(result).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await done;
    expect(socket.close).toHaveBeenCalledOnce();
  });
});

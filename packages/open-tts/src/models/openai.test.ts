import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  openAICallTextToSpeech,
  openAICompatCallTextToSpeech,
  listOpenAIModels,
  OPENAI_API_URL,
  OPENAI_RETIREMENT_DATE,
} from "./openai";
import { TTSErrorInfo, TTSModelOptions } from "./tts-model";
import { DEFAULT_SETTINGS } from "../player/TTSPluginSettings";

// Mock the global fetch
global.fetch = vi.fn();

describe("OpenAI Model API", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-28T00:00:00Z"));
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("openAICallTextToSpeech", () => {
    const mockOptions: TTSModelOptions = {
      apiKey: "test-api-key",
      apiUri: OPENAI_API_URL,
      voice: "alloy",
      instructions: undefined,
      model: "tts-1",
    };

    it("should make correct API call for basic TTS request", async () => {
      const mockAudioBytes = new ArrayBuffer(1024);
      const mockResponse = {
        ok: true,
        status: 200,
        arrayBuffer: vi.fn().mockResolvedValue(mockAudioBytes),
      };

      vi.mocked(fetch).mockResolvedValue(mockResponse as any);

      const result = await openAICallTextToSpeech(
        "Hello world",
        mockOptions,
        DEFAULT_SETTINGS,
        {},
      );

      expect(fetch).toHaveBeenCalledWith(`${OPENAI_API_URL}/v1/audio/speech`, {
        headers: {
          Authorization: "Bearer test-api-key",
          "Content-Type": "application/json",
        },
        method: "POST",
        body: JSON.stringify({
          model: "tts-1",
          voice: "alloy",
          input: "Hello world",
          speed: 1.0,
          response_format: "mp3",
        }),
      });

      expect(result.data).toBe(mockAudioBytes);
      expect(result.format).toBe("mp3");
    });

    it("should use custom API URL when provided", async () => {
      const customApiUrl = "https://custom-api.example.com";
      const mockAudioBytes = new ArrayBuffer(256);
      const mockResponse = {
        ok: true,
        status: 200,
        arrayBuffer: vi.fn().mockResolvedValue(mockAudioBytes),
      };

      vi.mocked(fetch).mockResolvedValue(mockResponse as any);

      const customOptions: TTSModelOptions = {
        ...mockOptions,
        apiUri: customApiUrl,
      };

      await openAICallTextToSpeech(
        "Custom endpoint test",
        customOptions,
        DEFAULT_SETTINGS,
        {},
      );

      expect(fetch).toHaveBeenCalledWith(
        `${customApiUrl}/v1/audio/speech`,
        expect.any(Object),
      );
    });

    it("should handle API errors correctly", async () => {
      const mockErrorResponse = {
        ok: false,
        status: 401,
        json: vi.fn().mockResolvedValue({
          error: {
            message: "Invalid API key",
            type: "invalid_request_error",
            code: "invalid_api_key",
            param: null,
          },
        }),
      };

      vi.mocked(fetch).mockResolvedValue(mockErrorResponse as any);

      await expect(
        openAICallTextToSpeech("Test", mockOptions, DEFAULT_SETTINGS, {}),
      ).rejects.toThrow("Request failed 'HTTP 401 error'");

      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("should handle network errors", async () => {
      vi.mocked(fetch).mockRejectedValue(new Error("Network error"));

      await expect(
        openAICallTextToSpeech("Test", mockOptions, DEFAULT_SETTINGS, {}),
      ).rejects.toThrow("Network error");
    });

    const cutoff = Date.parse(`${OPENAI_RETIREMENT_DATE}T00:00:00Z`);

    it.each(["gpt-4o-mini-tts", "tts-1", "tts-1-hd"])(
      "allows %s at 1ms before retirement cutoff",
      async (model) => {
        vi.setSystemTime(cutoff - 1);
        const mockAudioBytes = new ArrayBuffer(128);
        vi.mocked(fetch).mockResolvedValue({
          ok: true,
          status: 200,
          arrayBuffer: vi.fn().mockResolvedValue(mockAudioBytes),
        } as any);

        const result = await openAICallTextToSpeech(
          "Hello",
          { ...mockOptions, model },
          DEFAULT_SETTINGS,
          {},
        );

        expect(fetch).toHaveBeenCalledTimes(1);
        expect(result.data).toBe(mockAudioBytes);
      },
    );

    it.each([
      ["gpt-4o-mini-tts", 0],
      ["tts-1", 0],
      ["tts-1-hd", 0],
      ["tts-1", 1],
    ])(
      "auto-switches %s at cutoff+%dms to gpt-realtime-2.1-mini",
      async (model, offsetMs) => {
        vi.setSystemTime(cutoff + offsetMs);
        vi.mocked(fetch).mockResolvedValue({
          ok: true,
          status: 200,
          json: vi.fn().mockResolvedValue({ value: "ek_test_secret" }),
        } as any);

        class FakeWebSocket {
          onmessage: ((event: MessageEvent) => void) | null = null;
          onerror: (() => void) | null = null;
          onclose: (() => void) | null = null;
          constructor() {
            queueMicrotask(() => {
              this.onmessage?.({
                data: JSON.stringify({ type: "session.created" }),
              } as MessageEvent);
            });
          }
          send(payload: string) {
            const event = JSON.parse(payload);
            if (event.type === "response.create") {
              queueMicrotask(() => {
                this.onmessage?.({
                  data: JSON.stringify({
                    type: "response.output_audio.delta",
                    delta: btoa("\x01\x02\x03\x04"),
                  }),
                } as MessageEvent);
                this.onmessage?.({
                  data: JSON.stringify({
                    type: "response.done",
                    response: { status: "completed" },
                  }),
                } as MessageEvent);
              });
            }
          }
          close() {}
        }
        vi.stubGlobal("WebSocket", FakeWebSocket);

        const result = await openAICallTextToSpeech(
          "Hello",
          { ...mockOptions, model },
          DEFAULT_SETTINGS,
          {},
        );

        expect(fetch).toHaveBeenCalledTimes(1);
        expect(vi.mocked(fetch).mock.calls[0][0]).toBe(
          "https://api.openai.com/v1/realtime/client_secrets",
        );
        expect(result.format).toBe("pcm");
        expect(result.data.byteLength).toBe(4);
      },
    );

    it.each([
      [
        404,
        {
          error: {
            message: "Not found",
            code: "not_found",
            type: "invalid_request_error",
            param: null,
          },
        },
      ],
      [
        400,
        {
          error: {
            message: "The model `tts-1` does not exist",
            code: "model_not_found",
            type: "invalid_request_error",
            param: null,
          },
        },
      ],
    ])(
      "maps early HTTP %i model_not_found on retiring model to concise non-retryable unavailable error",
      async (status, body) => {
        vi.setSystemTime(cutoff - 10_000);
        vi.mocked(fetch).mockResolvedValue({
          ok: false,
          status,
          json: vi.fn().mockResolvedValue(body),
        } as any);

        const err = await openAICallTextToSpeech(
          "Hello",
          { ...mockOptions, model: "tts-1" },
          DEFAULT_SETTINGS,
          {},
        ).catch((e) => e);

        expect(err).toBeInstanceOf(TTSErrorInfo);
        expect(err.httpErrorCode).toBe(404);
        expect(err.ttsErrorCode()).toBe("model_unavailable");
        expect(err.isRetryable).toBe(false);
        expect(err.message).toBe(
          "Request failed 'Model unavailable, switch in settings'",
        );
        expect(err.ttsJsonMessage()).toContain("unavailable");
        expect(err.ttsJsonMessage()).toContain("gpt-realtime-2.1-mini");
      },
    );

    it("never gates openaicompat models after OpenAI retirement cutoff", async () => {
      vi.setSystemTime(cutoff + 60_000);
      const mockAudioBytes = new ArrayBuffer(64);
      vi.mocked(fetch).mockResolvedValue({
        ok: true,
        status: 200,
        arrayBuffer: vi.fn().mockResolvedValue(mockAudioBytes),
      } as any);

      const result = await openAICompatCallTextToSpeech(
        "Hello self-hosted",
        {
          apiKey: "",
          apiUri: "http://localhost:8000",
          voice: "alloy",
          model: "tts-1",
          responseFormat: "mp3",
        },
        DEFAULT_SETTINGS,
        {},
      );

      expect(fetch).toHaveBeenCalledTimes(1);
      expect(result.data).toBe(mockAudioBytes);
    });
  });

  describe("listOpenAIModels", () => {
    it("should fetch available models successfully", async () => {
      const mockModels = {
        data: ["tts-1", "tts-1-hd", "gpt-4o-mini-tts"],
      };
      const mockResponse = {
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue(mockModels),
      };

      vi.mocked(fetch).mockResolvedValue(mockResponse as any);

      const result = await listOpenAIModels(DEFAULT_SETTINGS);

      expect(fetch).toHaveBeenCalledWith(`${OPENAI_API_URL}/v1/models`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${DEFAULT_SETTINGS.openai_apiKey}`,
          "Content-Type": "application/json",
        },
      });

      expect(result).toEqual(mockModels.data);
    });

    it("should handle model listing errors", async () => {
      const mockErrorResponse = {
        ok: false,
        status: 403,
        json: vi.fn().mockResolvedValue({
          error: {
            message: "Insufficient permissions",
            type: "insufficient_quota",
            code: "insufficient_quota",
            param: null,
          },
        }),
      };

      vi.mocked(fetch).mockResolvedValue(mockErrorResponse as any);

      await expect(listOpenAIModels(DEFAULT_SETTINGS)).rejects.toThrow(
        "Request failed 'OpenAI account is out of credits'",
      );
    });
  });
});

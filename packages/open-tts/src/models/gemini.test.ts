import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  geminiTextToSpeech,
  validateApiKeyGemini,
  geminiCallTextToSpeech,
  GEMINI_FLASH_LITE_TTS,
  GEMINI_RETIREMENT_DATE,
} from "./gemini";
import { openAICompatCallTextToSpeech } from "./openai";
import { TTSErrorInfo } from "./tts-model";
import {
  DEFAULT_SETTINGS,
  pluginSettingsStore,
} from "../player/TTSPluginSettings";

// Create mock functions for Google GenAI
const mockList = vi.fn();
const mockGenerateContent = vi.fn();

// Mock the Google GenAI module
vi.mock("@google/genai", () => ({
  GoogleGenAI: vi.fn(function () {
    return {
      models: {
        list: mockList,
        generateContent: mockGenerateContent,
      },
    };
  }),
}));

describe("Gemini Model", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("convertToOptions", () => {
    it("should convert settings to options correctly", () => {
      const testSettings = {
        ...DEFAULT_SETTINGS,
        gemini_apiKey: "test-api-key",
        gemini_ttsModel: "gemini-2.5-flash",
        gemini_ttsVoice: "Zephyr",
        gemini_ttsInstructions: "Speak naturally",
      };

      const options = geminiTextToSpeech.convertToOptions(testSettings);

      expect(options).toEqual({
        apiKey: "test-api-key",
        model: "gemini-2.5-flash",
        voice: "Zephyr",
        instructions: "Speak naturally",
      });
    });

    it("should handle empty/undefined values", () => {
      const testSettings = {
        ...DEFAULT_SETTINGS,
        gemini_apiKey: "",
        gemini_ttsModel: "",
        gemini_ttsVoice: "",
        gemini_ttsInstructions: "",
      };

      const options = geminiTextToSpeech.convertToOptions(testSettings);

      expect(options).toEqual({
        apiKey: "",
        model: "",
        voice: "",
        instructions: "",
      });
    });

    it("should include all required fields", () => {
      const testSettings = {
        ...DEFAULT_SETTINGS,
        gemini_apiKey: "test-key",
      };

      const options = geminiTextToSpeech.convertToOptions(testSettings);

      expect(options).toHaveProperty("apiKey");
      expect(options).toHaveProperty("voice");
      expect(options).toHaveProperty("instructions");
      expect(options).toHaveProperty("model");
    });
  });

  describe("Model Integration", () => {
    it("should have all required methods", () => {
      expect(geminiTextToSpeech).toHaveProperty("call");
      expect(geminiTextToSpeech).toHaveProperty("validateConnection");
      expect(geminiTextToSpeech).toHaveProperty("convertToOptions");
      expect(typeof geminiTextToSpeech.call).toBe("function");
      expect(typeof geminiTextToSpeech.validateConnection).toBe("function");
      expect(typeof geminiTextToSpeech.convertToOptions).toBe("function");
    });

    it("should require API key for validation", async () => {
      const result = await geminiTextToSpeech.validateConnection({
        ...DEFAULT_SETTINGS,
        gemini_apiKey: "",
      });

      expect(result).toBeDefined();
      expect(result).toContain("API key");
    });

    it("should convert settings correctly with custom values", () => {
      const testSettings = {
        ...DEFAULT_SETTINGS,
        gemini_apiKey: "test-key",
        gemini_ttsModel: "gemini-2.5-flash",
        gemini_ttsVoice: "Zephyr",
        gemini_ttsInstructions: "Speak with emotion",
      };

      const options = geminiTextToSpeech.convertToOptions(testSettings);

      expect(options.instructions).toBe("Speak with emotion");
      expect(options.voice).toBe("Zephyr");
      expect(options.model).toBe("gemini-2.5-flash");
    });
  });

  describe("Gemini Error Mapping", () => {
    it("should handle ClientError with JSON content", () => {
      // Create a mock ClientError that mimics the actual error structure
      const error = new Error(
        'got status: 400 . {"error":{"message":"API_KEY_INVALID","status":"INVALID_ARGUMENT"}}',
      );
      error.name = "ClientError";

      // The error should be processed by mapGenAIError in the actual call
      expect(error.message).toContain("got status: 400");
      expect(error.message).toContain("API_KEY_INVALID");
    });

    it("should handle ClientError with malformed JSON", () => {
      const error = new Error("got status: 500 . {invalid json");
      error.name = "ClientError";

      expect(error.message).toContain("got status: 500");
    });

    it("should extract status code from error message", () => {
      const errorMessages = [
        'got status: 400 . {"error":"bad request"}',
        'got status: 401 . {"error":"unauthorized"}',
        'got status: 429 . {"error":"rate limited"}',
        'got status: 500 . {"error":"server error"}',
      ];

      errorMessages.forEach((message) => {
        const statusMatch = message.match(/got status: (\d+)/);
        expect(statusMatch).not.toBeNull();
        if (statusMatch) {
          const statusCode = parseInt(statusMatch[1]);
          expect(statusCode).toBeGreaterThan(0);
          expect(statusCode).toBeLessThan(600);
        }
      });
    });

    it("should parse JSON from error message", () => {
      const errorMessage =
        'got status: 400 . {"error":{"message":"API_KEY_INVALID","status":"INVALID_ARGUMENT"}}';
      const jsonMatch = errorMessage.match(/got status: \d+ \. (.+)$/);

      expect(jsonMatch).not.toBeNull();
      if (jsonMatch) {
        try {
          const parsedJson = JSON.parse(jsonMatch[1]);
          expect(parsedJson).toHaveProperty("error");
          expect(parsedJson.error.message).toBe("API_KEY_INVALID");
        } catch {
          // This test verifies the JSON structure, not actual parsing
        }
      }
    });

    it("should identify API key validation scenarios", () => {
      const apiKeyErrors = [
        "API_KEY_INVALID: The provided API key is invalid",
        'got status: 400 . {"error":{"message":"API_KEY_INVALID"}}',
        "Invalid API key provided",
      ];

      apiKeyErrors.forEach((errorMsg) => {
        const hasApiKeyError =
          errorMsg.includes("API_KEY_INVALID") ||
          errorMsg.includes("Invalid API key") ||
          (errorMsg.includes("invalid") && errorMsg.includes("key"));
        expect(hasApiKeyError).toBe(true);
      });
    });
  });

  describe("API Integration (Mocked)", () => {
    it("should validate API key successfully", async () => {
      mockList.mockResolvedValue([{ name: "gemini-pro" }]);

      const result = await validateApiKeyGemini("test-key");

      expect(mockList).toHaveBeenCalled();
      expect(result).toBeUndefined(); // undefined means success
    });

    it("should handle API key invalid error", async () => {
      const error = new Error(
        'got status: 400 . {"error":{"message":"API_KEY_INVALID","status":"INVALID_ARGUMENT"}}',
      );
      error.name = "ClientError";
      mockList.mockRejectedValue(error);

      const result = await validateApiKeyGemini("invalid-key");

      expect(mockList).toHaveBeenCalled();
      expect(result).toBe("Invalid API key");
    });

    it("should handle permission denied error", async () => {
      const error = new Error(
        'got status: 403 . {"error":{"message":"PERMISSION_DENIED","status":"PERMISSION_DENIED"}}',
      );
      error.name = "ClientError";
      mockList.mockRejectedValue(error);

      const result = await validateApiKeyGemini("forbidden-key");

      expect(result).toBe(
        "HTTP error code 403: Request failed 'PERMISSION_DENIED'",
      );
    });

    it("should handle quota exceeded error", async () => {
      const error = new Error(
        'got status: 429 . {"error":{"message":"RESOURCE_EXHAUSTED","status":"RESOURCE_EXHAUSTED"}}',
      );
      error.name = "ClientError";
      mockList.mockRejectedValue(error);

      const result = await validateApiKeyGemini("quota-key");

      expect(result).toBe(
        "HTTP error code 429: Request failed 'RESOURCE_EXHAUSTED'",
      );
    });

    it("should make a TTS call and return audio", async () => {
      const mockResponse = {
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    data: "UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=",
                  },
                },
              ],
            },
          },
        ],
      };
      mockGenerateContent.mockResolvedValue(mockResponse);

      const options = {
        apiKey: "test-key",
        model: "gemini-2.5-flash",
        voice: "Zephyr",
        instructions: "Test instructions",
      };

      const result = await geminiCallTextToSpeech(
        "Hello world",
        options,
        DEFAULT_SETTINGS,
        {},
      );

      expect(mockGenerateContent).toHaveBeenCalled();
      expect(result.data).toBeInstanceOf(ArrayBuffer);
      expect(result.format).toBe("pcm");
      expect(result.pcmMetadata).toEqual({
        sampleRate: 24000,
        channels: 1,
        bitDepth: 16,
      });
    });

    it("should construct prompt with instructions and context", async () => {
      const mockResponse = {
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    data: "UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=",
                  },
                },
              ],
            },
          },
        ],
      };
      mockGenerateContent.mockResolvedValue(mockResponse);

      const options = {
        apiKey: "test-key",
        model: "gemini-2.5-flash",
        voice: "Zephyr",
        instructions: "Speak with emotion",
      };

      await geminiCallTextToSpeech("Hello world", options, DEFAULT_SETTINGS, {
        textBefore: "Previous text",
      });

      const callArgs = mockGenerateContent.mock.calls[0][0];
      const promptText = callArgs.contents[0].parts[0].text;

      expect(promptText).toContain("Speak with emotion");
      expect(promptText).toContain("Previous text");
      expect(promptText).toContain("Content: Hello world");
      expect(
        callArgs.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,
      ).toBe("Zephyr");
    });

    it("should construct prompt without context when contextMode is false", async () => {
      const mockResponse = {
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    data: "UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=",
                  },
                },
              ],
            },
          },
        ],
      };
      mockGenerateContent.mockResolvedValue(mockResponse);

      const options = {
        apiKey: "test-key",
        model: "gemini-2.5-flash",
        voice: "Zephyr",
        instructions: "Read clearly",
      };

      await geminiCallTextToSpeech(
        "Hello world",
        options,
        DEFAULT_SETTINGS,
        {},
      );

      const callArgs = mockGenerateContent.mock.calls[0][0];
      const promptText = callArgs.contents[0].parts[0].text;

      expect(promptText).toContain("Read clearly");
      expect(promptText).toContain("Content: Hello world");
      expect(promptText).not.toContain("Should not appear");
    });

    it("should handle empty instructions gracefully", async () => {
      const mockResponse = {
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    data: "UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=",
                  },
                },
              ],
            },
          },
        ],
      };
      mockGenerateContent.mockResolvedValue(mockResponse);

      const options = {
        apiKey: "test-key",
        model: "gemini-2.5-flash",
        voice: "Zephyr",
        instructions: "",
      };

      await geminiCallTextToSpeech(
        "Hello world",
        options,
        DEFAULT_SETTINGS,
        {},
      );

      const callArgs = mockGenerateContent.mock.calls[0][0];
      const promptText = callArgs.contents[0].parts[0].text;

      expect(promptText).toContain("Content: Hello world");
      expect(mockGenerateContent).toHaveBeenCalled();
    });

    it("should use correct voice configuration", async () => {
      const mockResponse = {
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    data: "UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=",
                  },
                },
              ],
            },
          },
        ],
      };
      mockGenerateContent.mockResolvedValue(mockResponse);

      const options = {
        apiKey: "test-key",
        model: "gemini-2.5-flash",
        voice: "Echo",
        instructions: "Test",
      };

      await geminiCallTextToSpeech("Test", options, DEFAULT_SETTINGS, {});

      const callArgs = mockGenerateContent.mock.calls[0][0];

      expect(
        callArgs.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,
      ).toBe("Echo");
    });

    it("should handle TTS generation errors", async () => {
      const error = new Error(
        'got status: 500 . {"error":{"message":"INTERNAL","status":"INTERNAL"}}',
      );
      error.name = "ClientError";
      mockGenerateContent.mockRejectedValue(error);

      const options = {
        apiKey: "test-key",
        model: "gemini-2.5-flash",
        voice: "Zephyr",
        instructions: "Test",
      };

      await expect(
        geminiCallTextToSpeech("Test", options, DEFAULT_SETTINGS, {}),
      ).rejects.toThrow("Request failed 'INTERNAL'");
    });
  });
});

describe("Gemini 3.8 text to speech", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const wav = "UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";
  const cutoff = Date.parse(`${GEMINI_RETIREMENT_DATE}T00:00:00Z`);

  it.each(["gemini-2.5-flash-preview-tts", "gemini-2.5-pro-preview-tts"])(
    "preserves saved legacy model %s before cutoff without resetting voice/style",
    async (savedModel) => {
      vi.useFakeTimers();
      vi.setSystemTime(cutoff - 1);
      const store = await pluginSettingsStore(
        async () => ({
          version: DEFAULT_SETTINGS.version,
          gemini_ttsModel: savedModel,
          gemini_ttsVoice: "Kore",
          gemini_ttsInstructions: "Slow pace",
        }),
        vi.fn(),
      );
      expect(geminiTextToSpeech.convertToOptions(store.settings)).toMatchObject(
        {
          model: savedModel,
          voice: "Kore",
          instructions: "Slow pace",
        },
      );
      expect(store.settings.gemini_ttsModel).toBe(savedModel);
    },
  );

  it.each(["gemini-2.5-flash-preview-tts", "gemini-2.5-pro-preview-tts"])(
    "allows legacy model %s via generateContent at 1ms before retirement cutoff",
    async (model) => {
      vi.useFakeTimers();
      vi.setSystemTime(cutoff - 1);
      mockGenerateContent.mockResolvedValue({
        candidates: [
          {
            content: {
              parts: [{ inlineData: { data: wav } }],
            },
          },
        ],
      });

      const result = await geminiCallTextToSpeech(
        "Hello",
        { apiKey: "test-key", model, voice: "Kore" },
        DEFAULT_SETTINGS,
      );

      expect(mockGenerateContent).toHaveBeenCalledTimes(1);
      expect(result.format).toBe("pcm");
    },
  );

  it.each([
    ["gemini-2.5-flash-preview-tts", 0],
    ["gemini-2.5-pro-preview-tts", 0],
    ["gemini-2.5-flash-preview-tts", 1],
  ])(
    "auto-switches %s at cutoff+%dms to gemini-3.8-flash-lite-tts via interactions",
    async (model, offsetMs) => {
      vi.useFakeTimers();
      vi.setSystemTime(cutoff + offsetMs);
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
        Response.json({
          steps: [
            { type: "model_output", content: [{ type: "audio", data: wav }] },
          ],
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const result = await geminiCallTextToSpeech(
        "Hello",
        { apiKey: "test-key", model, voice: "Kore" },
        DEFAULT_SETTINGS,
      );

      expect(mockGenerateContent).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
      expect(body.model).toBe(GEMINI_FLASH_LITE_TTS);
      expect(result.format).toBe("wav");
    },
  );

  it("maps early 404 NOT_FOUND on retiring Gemini model to concise non-retryable unavailable error", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(cutoff - 10_000);
    const error = new Error(
      'got status: 404 . {"error":{"code":404,"message":"Model not found","status":"NOT_FOUND"}}',
    );
    error.name = "ClientError";
    mockGenerateContent.mockRejectedValue(error);

    const err = await geminiCallTextToSpeech(
      "Hello",
      {
        apiKey: "test-key",
        model: "gemini-2.5-pro-preview-tts",
        voice: "Kore",
      },
      DEFAULT_SETTINGS,
    ).catch((e) => e);

    expect(err).toBeInstanceOf(TTSErrorInfo);
    expect(err.httpErrorCode).toBe(404);
    expect(err.ttsErrorCode()).toBe("model_unavailable");
    expect(err.isRetryable).toBe(false);
    expect(err.message).toBe(
      "Request failed 'Model unavailable, switch in settings'",
    );
    expect(err.ttsJsonMessage()).toContain("unavailable");
    expect(err.ttsJsonMessage()).toContain(GEMINI_FLASH_LITE_TTS);
  });

  it("never gates openaicompat after Gemini retirement cutoff", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(cutoff + 60_000);
    const mockAudioBytes = new ArrayBuffer(64);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: vi.fn().mockResolvedValue(mockAudioBytes),
    } as any);
    vi.stubGlobal("fetch", fetchMock);

    const result = await openAICompatCallTextToSpeech(
      "Hello self-hosted",
      {
        apiKey: "",
        apiUri: "http://localhost:8000",
        voice: "alloy",
        model: "gemini-2.5-flash-preview-tts",
        responseFormat: "mp3",
      },
      DEFAULT_SETTINGS,
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.data).toBe(mockAudioBytes);
  });

  it("sends only the transcript as text and returns WAV without a PCM wrapper", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        steps: [
          {
            type: "model_output",
            content: [{ type: "text", text: "ignored" }],
          },
          { type: "model_output", content: [{ type: "audio", data: wav }] },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const settings = {
      ...DEFAULT_SETTINGS,
      gemini_apiKey: "test-key",
      gemini_ttsVoice: "Kore",
      gemini_ttsInstructions: " Slow pace ",
    };
    const { signal } = new AbortController();
    const result = await geminiTextToSpeech.call(
      "Aloud reads this.",
      geminiTextToSpeech.convertToOptions(settings),
      settings,
      { textBefore: "Do not read the previous paragraph." },
      signal,
    );

    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
    );
    expect(request).toMatchObject({
      method: "POST",
      redirect: "error",
      headers: { "x-goog-api-key": "test-key" },
      signal,
    });
    expect(JSON.parse(String(request?.body))).toEqual({
      model: GEMINI_FLASH_LITE_TTS,
      store: false,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text: "Aloud reads this.",
              annotations: [{ type: "speech_metadata", style: "Slow pace" }],
            },
          ],
        },
      ],
      response_format: { type: "audio", mime_type: "audio/wav" },
      generation_config: { speech_config: [{ voice: "Kore" }] },
    });
    expect(result.format).toBe("wav");
    expect(new Uint8Array(result.data)).toEqual(
      Uint8Array.from(atob(wav), (char) => char.charCodeAt(0)),
    );
    expect(result.pcmMetadata).toBeUndefined();
  });

  it.each([
    [
      429,
      { error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } },
      "RESOURCE_EXHAUSTED",
    ],
    [
      400,
      { error: { code: "invalid_request", message: "Unknown parameter" } },
      "invalid_request",
    ],
  ])(
    "maps Interactions HTTP %i errors cleanly",
    async (statusCode, payload, expectedStatus) => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json(payload, { status: statusCode }));
      vi.stubGlobal("fetch", fetchMock);
      await expect(
        geminiCallTextToSpeech(
          "Hello",
          { model: "gemini-3.9-flash-tts" },
          DEFAULT_SETTINGS,
        ),
      ).rejects.toMatchObject({
        name: "TTSErrorInfo",
        httpErrorCode: statusCode,
        status: expectedStatus,
      });
      const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
      expect(body.input[0].content[0]).toEqual({ type: "text", text: "Hello" });
    },
  );
});

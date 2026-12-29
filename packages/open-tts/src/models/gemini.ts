import { Content, GenerateContentResponse, GoogleGenAI } from "@google/genai";
import { base64ToArrayBuffer } from "../util/misc";
import {
  createModelUnavailableError,
  getRetiredModelReplacement,
} from "./retirement";
import {
  AudioTextContext,
  ErrorMessage,
  REQUIRE_API_KEY,
  TTSErrorInfo,
  type TTSModel,
  type TTSModelOptions,
} from "./tts-model";
import type { AudioData } from "./tts-model";
import type { TTSPluginSettings } from "../player/TTSPluginSettings";

export const GEMINI_API_URL = "https://generativelanguage.googleapis.com";

export const GEMINI_RETIREMENT_DATE = "2027-01-30";
export const GEMINI_FLASH_LITE_TTS = "gemini-3.8-flash-lite-tts";
export const GEMINI_FLASH_TTS = "gemini-3.8-flash-tts";

export interface GeminiModel {
  label: string;
  value: string;
  retiresOn?: string;
  replacement?: string;
  transport: "interactions" | "generateContent";
}

export const DEFAULT_GEMINI_MODELS: readonly GeminiModel[] = [
  {
    label: "Gemini 3.8 Flash-Lite Text-to-Speech",
    value: GEMINI_FLASH_LITE_TTS,
    transport: "interactions",
  },
  {
    label: "Gemini 3.8 Flash Text-to-Speech",
    value: GEMINI_FLASH_TTS,
    transport: "interactions",
  },
  {
    label: "Gemini 2.5 Flash Preview Text-to-Speech",
    value: "gemini-2.5-flash-preview-tts",
    retiresOn: GEMINI_RETIREMENT_DATE,
    replacement: GEMINI_FLASH_LITE_TTS,
    transport: "generateContent",
  },
  {
    label: "Gemini 2.5 Pro Preview Text-to-Speech",
    value: "gemini-2.5-pro-preview-tts",
    retiresOn: GEMINI_RETIREMENT_DATE,
    replacement: GEMINI_FLASH_LITE_TTS,
    transport: "generateContent",
  },
] as const;

function geminiUnavailableError(
  model: string,
  replacement: string,
): TTSErrorInfo {
  return createModelUnavailableError(
    `Gemini model ${model} is unavailable. Switch to ${replacement} in settings.`,
  );
}

export const geminiTextToSpeech: TTSModel = {
  call: geminiCallTextToSpeech,
  validateConnection: async (settings) => {
    if (!settings.gemini_apiKey) {
      return REQUIRE_API_KEY;
    }
    return await validateApiKeyGemini(settings.gemini_apiKey);
  },
  convertToOptions: (settings): TTSModelOptions => {
    return {
      apiKey: settings.gemini_apiKey,
      voice: settings.gemini_ttsVoice,
      instructions: settings.gemini_ttsInstructions,
      model: settings.gemini_ttsModel,
    };
  },
  migrateSettings: (settings, now = Date.now()) => {
    const replacement = getRetiredModelReplacement(
      DEFAULT_GEMINI_MODELS,
      settings.gemini_ttsModel,
      now,
    );
    if (!replacement) {
      return undefined;
    }
    const from = settings.gemini_ttsModel;
    settings.gemini_ttsModel = replacement;
    const shouldNotify =
      settings.modelProvider === "gemini" || Boolean(settings.gemini_apiKey);
    return {
      provider: "gemini",
      from,
      to: replacement,
      ...(shouldNotify
        ? { notice: `Switched from retired ${from} to ${replacement}.` }
        : {}),
    };
  },
};

export async function validateApiKeyGemini(
  apiKey: string,
): Promise<string | undefined> {
  const ai = new GoogleGenAI({ apiKey });
  try {
    await ai.models.list();
  } catch (error) {
    const mapped = mapGenAIError(error);
    if (
      mapped.httpErrorCode === 400 &&
      JSON.stringify(mapped).includes("API_KEY_INVALID")
    ) {
      return "Invalid API key";
    } else if (mapped.httpErrorCode !== undefined) {
      return `HTTP error code ${mapped.httpErrorCode}: ${mapped.message}`;
    } else {
      return mapped.message;
    }
  }
}

/**
 * reraises the exception as a TTSErrorInfo, mapping google gen ai error to a tts error info
 */
function mapGenAIError(error: unknown): TTSErrorInfo {
  if (!(error instanceof Error)) {
    return new TTSErrorInfo("unknown", {
      error: {
        message: "Unknown error type",
        type: "unknown",
        code: "unknown",
        param: null,
      },
    });
  } else if (error.name !== "ClientError") {
    return new TTSErrorInfo(error.name, {
      error: {
        message: error.message,
        type: error.name,
        code: "unknown",
        param: null,
      },
    });
  }

  // Extract JSON from error message if present
  // Format: "got status: {statusCode} . {jsonObject}"
  const message = error.message;
  const jsonStart = message.indexOf(". {");

  if (jsonStart !== -1) {
    try {
      const jsonStr = message.substring(jsonStart + 2); // Skip '. '
      const geminiResponse = JSON.parse(jsonStr);

      if (geminiResponse.error) {
        const geminiError = geminiResponse.error;

        // Extract HTTP status code from message prefix
        const statusMatch = message.match(/got status: (\d+)/);
        const httpErrorCode = statusMatch
          ? parseInt(statusMatch[1], 10)
          : undefined;

        // Map to ErrorMessage format expected by TTSErrorInfo
        const errorDetails = {
          error: {
            message: geminiError.message || "Unknown error",
            type: geminiError.status || "unknown",
            code: String(geminiError.code || "unknown"),
            param: geminiError.details || null,
          },
        };

        return new TTSErrorInfo(
          geminiError.status || error.name,
          errorDetails,
          httpErrorCode,
        );
      }
    } catch (parseError) {
      console.warn("Failed to parse Gemini error JSON:", parseError);
      return new TTSErrorInfo(error.name || "ClientError", {
        error: {
          message: error.message,
          type: error.name,
          code: "unknown",
          param: null,
        },
      });
    }
  }

  // Fallback for any other error format
  return new TTSErrorInfo(error.name || "ClientError", {
    error: {
      message: error.message,
      type: error.name || "unknown",
      code: "unknown",
      param: null,
    },
  });
}

export async function geminiCallTextToSpeech(
  text: string,
  options: TTSModelOptions,
  settings: TTSPluginSettings,
  context: AudioTextContext = {},
  signal?: AbortSignal,
): Promise<AudioData> {
  const requestedModel = options.model || GEMINI_FLASH_LITE_TTS;
  const model =
    getRetiredModelReplacement(DEFAULT_GEMINI_MODELS, requestedModel) ??
    requestedModel;
  const modelEntry = DEFAULT_GEMINI_MODELS.find(
    (entry) => entry.value === model,
  );
  const replacement = modelEntry?.replacement ?? GEMINI_FLASH_LITE_TTS;

  const useLegacyGenerateContent =
    modelEntry?.transport === "generateContent" ||
    (!modelEntry && model.startsWith("gemini-2.5-"));
  if (!useLegacyGenerateContent) {
    return generateSpeechInteraction(text, model, options, signal);
  }

  const ai = new GoogleGenAI({ apiKey: options.apiKey });
  let response: GenerateContentResponse;
  try {
    // The @google/genai SDK does not currently expose AbortSignal, so we race
    // the SDK promise against the signal to free the caller on cancel. The
    // underlying HTTPS request may continue in the background.
    const generate = ai.models.generateContent({
      model,
      contents: formatMessages(options.instructions, context, text),
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: options.voice && {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: options.voice },
          },
        },
      },
    });
    response = signal ? await raceAbort(generate, signal) : await generate;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    const mapped = mapGenAIError(error);
    if (
      modelEntry?.retiresOn &&
      (mapped.httpErrorCode === 404 ||
        mapped.status === "NOT_FOUND" ||
        mapped.errorDetails?.error?.type === "NOT_FOUND")
    ) {
      throw geminiUnavailableError(model, replacement);
    }
    throw mapped;
  }
  const res = response.candidates?.[0]?.content?.parts?.[0];
  const generation = res?.inlineData?.data;
  if (!generation) {
    console.error("Gemini response missing generations:", res);
    throw new Error("Gemini response missing generations");
  }

  // Return native PCM format - conversion happens in the shared audio layer
  return {
    data: base64ToArrayBuffer(generation),
    format: "pcm",
    pcmMetadata: {
      sampleRate: 24000,
      channels: 1,
      bitDepth: 16,
    },
  };
}

interface SpeechInteractionResponse {
  steps?: {
    type: string;
    content?: { type: string; data?: string }[];
  }[];
}

async function generateSpeechInteraction(
  text: string,
  model: string,
  options: TTSModelOptions,
  signal?: AbortSignal,
): Promise<AudioData> {
  const style = options.instructions?.trim();
  const response = await fetch(`${GEMINI_API_URL}/v1beta/interactions`, {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": options.apiKey ?? "",
    },
    signal,
    body: JSON.stringify({
      model,
      store: false,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text,
              ...(style && {
                annotations: [{ type: "speech_metadata", style }],
              }),
            },
          ],
        },
      ],
      response_format: { type: "audio", mime_type: "audio/wav" },
      generation_config: {
        speech_config: [{ voice: options.voice || "Zephyr" }],
      },
    }),
  });

  if (!response.ok) {
    let errorDetails: ErrorMessage | undefined;
    let status = `HTTP ${response.status} error`;
    try {
      const parsed = (await response.json()) as {
        error?: {
          message?: string;
          status?: string;
          code?: string | number;
          details?: unknown;
        };
      };
      if (parsed?.error) {
        status = parsed.error.status || String(parsed.error.code || status);
        errorDetails = {
          error: {
            message: parsed.error.message || "Unknown error",
            type: parsed.error.status || String(parsed.error.code || "unknown"),
            code: String(parsed.error.code || response.status),
            param: parsed.error.details || null,
          },
        };
      }
    } catch {
      // non-JSON error body
    }
    throw new TTSErrorInfo(status, errorDetails, response.status);
  }

  const { steps }: SpeechInteractionResponse = await response.json();
  const audio = steps
    ?.filter((step) => step.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .filter((part) => part.type === "audio" && part.data)
    .pop();
  if (!audio?.data) {
    throw new Error("Gemini response missing generations");
  }
  return { data: base64ToArrayBuffer(audio.data), format: "wav" };
}

function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener("abort", onAbort);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(
          error instanceof Error || error instanceof DOMException
            ? error
            : new Error(String(error)),
        );
      },
    );
  });
}

function formatMessages(
  instructions: string | undefined,
  context: AudioTextContext = {},
  text: string,
): Content[] {
  let prompt =
    'Read aloud only the final content that is prefixed with "Content: ". Do not read any other text. Do not read the "Content: " prefix.';
  if (instructions) {
    prompt += `\n\nStyle the voice according to the following instructions:
<instructions>
    ${instructions}
</instructions>`;
  }
  if (context.textBefore) {
    prompt += `\n\nRead the content continuing from this previously ready passage:
<previous_context>
    ${context.textBefore}
</previous_context>`;
  }
  prompt += `\n\nContent: ${text}`;
  return [{ role: "user", parts: [{ text: prompt }] }];
}

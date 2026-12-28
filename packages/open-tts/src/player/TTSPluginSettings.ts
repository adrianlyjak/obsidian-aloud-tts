import { action, observable } from "mobx";
import { TTSModelOptions } from "../models/tts-model";
import { debounce } from "../util/misc";
import { hashStrings } from "../util/Minhash";
import {
  DEFAULT_GEMINI_MODELS,
  GEMINI_FLASH_LITE_TTS,
  GEMINI_RETIREMENT_DATE,
} from "../models/gemini";
import { OPENAI_API_URL } from "../models/openai";
import { REGISTRY } from "../models/registry";
import {
  getRetiredModelReplacement,
  isModelRetired,
} from "../models/retirement";
export { MARKETING_NAME, MARKETING_NAME_LONG } from "../marketing";

export type TTSPluginSettings = {
  modelProvider: ModelProvider;
  chunkType: "sentence" | "paragraph";
  playbackSpeed: number;
  cacheType: "local" | "vault";
  cacheDurationMillis: number;
  showPlayerView: PlayerViewMode;
  showEditorActionButton: boolean;
  autoScrollPlayerView: boolean;
  version: number;
  audioFolder: string;
  audioExportDestination: AudioExportDestination;
} & (GeminiModelConfig &
  HumeModelConfig &
  OpenAIModelConfig &
  OpenAICompatModelConfig &
  ElevenLabsModelConfig &
  AzureModelConfig &
  MinimaxModelConfig &
  FishModelConfig &
  InworldModelConfig &
  PollyModelConfig);

export interface InworldModelConfig {
  /** the API key to use */
  inworld_apiKey: string;
  /** the model to use */
  inworld_modelId: string;
  /** the voice ID to use */
  inworld_voiceId: string;
}

export interface GeminiModelConfig {
  /** the API key to use */
  gemini_apiKey: string;
  /** the model to use (tts vs tts-hd etc.*/
  gemini_ttsModel: string;
  /** the voice string id to use. Required */
  gemini_ttsVoice: string;
  /** the instructions to use for voice quality. Only applicable to gpt-4o-mini-tts */
  gemini_ttsInstructions?: string;
}

export interface HumeModelConfig {
  /** the API key to use */
  hume_apiKey: string;
  /** the voice UUID to use. I think required */
  hume_ttsVoice?: string;
  /** user defined voices or shared voices */
  hume_sourceType: string;
  /** the instructions to use for voice quality */
  hume_ttsInstructions?: string;
}

export interface OpenAIModelConfig {
  /** the API key to use */
  openai_apiKey: string;
  /** the model to use (tts vs tts-hd etc.*/
  openai_ttsModel: string;
  /** the voice string id to use. Required */
  openai_ttsVoice: string;
  /** the instructions to use for voice quality. Only applicable to gpt-4o-mini-tts */
  openai_ttsInstructions?: string;
}

/** Response formats supported by OpenAI-compatible TTS APIs */
export type OpenAICompatResponseFormat = "mp3" | "wav" | "pcm";

export interface OpenAICompatModelConfig {
  /** the API key to use. Not required */
  openaicompat_apiKey: string;
  /** the backend openai compatible API URL to use */
  openaicompat_apiBase: string;
  /** the model to use. Depends on the backend.*/
  openaicompat_ttsModel: string;
  /** the voice string id to use. Required. Depends on the backend. */
  openaicompat_ttsVoice: string;
  /** the response format to request from the API (mp3, wav, pcm). Defaults to mp3. */
  openaicompat_responseFormat: OpenAICompatResponseFormat;
  /** the generation speed to request from compatible TTS APIs. Defaults to 1. */
  openaicompat_generationSpeed: number;
}

export interface ElevenLabsModelConfig {
  /** the API key to use */
  elevenlabs_apiKey: string;
  /** the model to use */
  elevenlabs_model: string;
  /** the voice ID to use. Required */
  elevenlabs_voice: string;
  /** voice stability setting (0-1) */
  elevenlabs_stability?: number;
  /** voice similarity boost setting (0-1) */
  elevenlabs_similarity?: number;
}

export interface AzureModelConfig {
  /** the API key to use */
  azure_apiKey: string;
  /** the Azure region to use */
  azure_region: string;
  /** the voice to use. Required */
  azure_voice: string;
  /** the output format for the audio */
  azure_outputFormat: string;
}

export interface MinimaxModelConfig {
  /** the API key to use */
  minimax_apiKey: string;
  /** the Minimax GroupId to use (required) */
  minimax_groupId: string;
  /** the model to use */
  minimax_ttsModel: string;
  /** the voice id to use */
  minimax_ttsVoice: string;
  /** whether to use the China mainland endpoint (api.minimaxi.com) instead of international (api.minimax.io) */
  minimax_useChinaEndpoint: boolean;
}

export type FishModel = "s1" | "s2-pro";
export type FishVoiceSource = "my-voices" | "custom";
export type FishSentencePause = "none" | "short" | "long";

export interface FishModelConfig {
  /** the API key to use */
  fish_apiKey: string;
  /** the Fish Audio TTS model to use */
  fish_model: FishModel;
  /** whether to pick from account voices or enter an ID manually */
  fish_voiceSource: FishVoiceSource;
  /** the voice model ID to use as reference_id */
  fish_voiceId: string;
  /** Fish Audio pause control to insert between sentences */
  fish_sentencePause: FishSentencePause;
}

export interface PollyModelConfig {
  /** AWS Access Key ID */
  polly_accessKeyId: string;
  /** AWS Secret Access Key */
  polly_secretAccessKey: string;
  /** AWS region (e.g., us-east-1) */
  polly_region: string;
  /** Polly voice id to use (e.g., Joanna) */
  polly_voiceId: string;
  /** Polly engine (standard or neural) */
  polly_engine: "standard" | "neural";
}

export const playViewModes = [
  "always",
  "always-mobile",
  "playing",
  "never",
] as const;

export type PlayerViewMode = (typeof playViewModes)[number];

export function isPlayerViewMode(value: unknown): value is PlayerViewMode {
  return playViewModes.includes(value as PlayerViewMode);
}

export const audioExportDestinations = ["vault", "download", "prompt"] as const;

export type AudioExportDestination = (typeof audioExportDestinations)[number];

export function isAudioExportDestination(
  value: unknown,
): value is AudioExportDestination {
  return audioExportDestinations.includes(value as AudioExportDestination);
}

export function voiceHash(options: TTSModelOptions): string {
  return hashStrings([
    [
      options.apiUri || "",
      options.model || "",
      options.voice || "",
      options.instructions || "",
      options.generationSpeed ?? 1,
    ].join("|"),
  ])[0].toString();
}

export const modelProviders = [
  "openai",
  "openaicompat",
  "azure",
  "elevenlabs",
  "gemini",
  "hume",
  "minimax",
  "fish",
  "inworld",
  "polly",
] as const;
export type ModelProvider = (typeof modelProviders)[number];

const LEGACY_GEMINI_TTS_MODEL = "gemini-2.5-flash-preview-tts";

export const DEFAULT_SETTINGS: TTSPluginSettings = {
  modelProvider: "openai",
  chunkType: "sentence",
  playbackSpeed: 1.0,
  cacheDurationMillis: 1000 * 60 * 60 * 24 * 7, // 7 days
  cacheType: "local",
  showPlayerView: "always-mobile",
  showEditorActionButton: true,
  autoScrollPlayerView: true,
  // gemini
  gemini_apiKey: "",
  gemini_ttsModel: GEMINI_FLASH_LITE_TTS,
  gemini_ttsVoice: "Zephyr",
  gemini_ttsInstructions: undefined,
  // hume
  hume_apiKey: "",
  hume_ttsVoice: undefined,
  hume_sourceType: "HUME_AI",
  hume_ttsInstructions: undefined,
  // openai
  openai_apiKey: "",
  openai_ttsModel: "gpt-4o-mini-tts",
  openai_ttsVoice: "shimmer",
  openai_ttsInstructions: undefined,
  // openaicompat
  openaicompat_apiKey: "",
  openaicompat_apiBase: "",
  openaicompat_ttsModel: "",
  openaicompat_ttsVoice: "",
  openaicompat_responseFormat: "mp3",
  openaicompat_generationSpeed: 1,
  // elevenlabs
  elevenlabs_apiKey: "",
  elevenlabs_model: "eleven_multilingual_v2",
  elevenlabs_voice: "",
  elevenlabs_stability: 0.5,
  elevenlabs_similarity: 0.75,
  // azure
  azure_apiKey: "",
  azure_region: "eastus",
  azure_voice: "en-US-JennyNeural",
  azure_outputFormat: "audio-24khz-96kbitrate-mono-mp3",

  // minimax
  minimax_apiKey: "",
  minimax_groupId: "",
  minimax_ttsModel: "speech-2.6-turbo",
  minimax_ttsVoice: "English_expressive_narrator",
  minimax_useChinaEndpoint: false,

  // fish
  fish_apiKey: "",
  fish_model: "s2-pro",
  fish_voiceSource: "custom",
  fish_voiceId: "",
  fish_sentencePause: "none",

  // inworld
  inworld_apiKey: "",
  inworld_modelId: "inworld-tts-1",
  inworld_voiceId: "Ronald",

  // polly
  polly_accessKeyId: "",
  polly_secretAccessKey: "",
  polly_region: "us-east-1",
  polly_voiceId: "Joanna",
  polly_engine: "neural",

  version: 2,
  audioFolder: "aloud",
  audioExportDestination: "download",
} as const;

export interface RetiredModelMigration {
  provider: ModelProvider;
  from: string;
  to: string;
}

export interface PluginSettingsStoreOptions {
  onRetiredModelMigrated?: (migration: RetiredModelMigration) => void;
}

export function migrateRetiredModelSettings(
  settings: TTSPluginSettings,
  provider?: ModelProvider,
  now: number = Date.now(),
): RetiredModelMigration[] {
  if (provider && provider !== "gemini") {
    return [];
  }
  const replacement = getRetiredModelReplacement(
    DEFAULT_GEMINI_MODELS,
    settings.gemini_ttsModel,
    now,
  );
  if (!replacement) {
    return [];
  }
  const from = settings.gemini_ttsModel;
  settings.gemini_ttsModel = replacement;
  return [{ provider: "gemini", from, to: replacement }];
}

export function resolveRetiredModelOptions(
  options: TTSModelOptions,
  settings: TTSPluginSettings,
  now: number = Date.now(),
): TTSModelOptions {
  const provider = options.provider ?? settings.modelProvider;
  if (provider !== "gemini") {
    return options;
  }
  const replacement = getRetiredModelReplacement(
    DEFAULT_GEMINI_MODELS,
    options.model,
    now,
  );
  return replacement ? { ...options, model: replacement } : options;
}

function shouldNotifyMigration(
  settings: TTSPluginSettings,
  migration: RetiredModelMigration,
): boolean {
  return (
    settings.modelProvider === migration.provider ||
    (migration.provider === "gemini" && Boolean(settings.gemini_apiKey))
  );
}

export interface TTSPluginSettingsStore {
  settings: TTSPluginSettings;
  apiKeyValid?: boolean;
  apiKeyError?: string;
  checkApiKey: () => void;
  migrateRetiredModels: (
    provider?: ModelProvider,
  ) => Promise<RetiredModelMigration[]>;
  updateSettings: (settings: Partial<TTSPluginSettings>) => Promise<void>;
  updateModelSpecificSettings: (
    provider: ModelProvider,
    settings: Partial<TTSPluginSettings>,
  ) => Promise<void>;
  setSpeed(speed: number): void;
}

export async function pluginSettingsStore(
  loadData: () => Promise<unknown>,
  saveData: (data: unknown) => Promise<void>,
  options?: PluginSettingsStoreOptions,
): Promise<TTSPluginSettingsStore> {
  const store = observable(
    {
      settings: parsePluginSettings(await loadData()),
      apiKeyValid: undefined,
      apiKeyError: undefined,
      setApiKeyValidity(valid?: boolean, error?: string) {
        this.apiKeyValid = valid;
        this.apiKeyError = error;
      },
      checkApiKey: debounce(async () => {
        store.setApiKeyValidity(undefined, undefined);
        const error = await REGISTRY[
          store.settings.modelProvider
        ].validateConnection(store.settings);
        store.setApiKeyValidity(error ? false : true, error);
      }, 500),
      migrateRetiredModels: async (
        provider?: ModelProvider,
      ): Promise<RetiredModelMigration[]> => {
        const migrations = migrateRetiredModelSettings(
          store.settings,
          provider,
        );
        if (migrations.length === 0) {
          return [];
        }
        await saveData(store.settings);
        for (const migration of migrations) {
          if (shouldNotifyMigration(store.settings, migration)) {
            options?.onRetiredModelMigrated?.(migration);
          }
        }
        return migrations;
      },
      updateSettings: async (
        update: Partial<TTSPluginSettings>,
      ): Promise<void> => {
        const model = REGISTRY[store.settings.modelProvider];
        const optionsBefore = model.convertToOptions(store.settings);
        const providerBefore = store.settings.modelProvider;
        Object.assign(store.settings, update);
        const optionsAfter = model.convertToOptions(store.settings);
        if (
          optionsBefore.apiKey !== optionsAfter.apiKey ||
          optionsBefore.apiUri !== optionsAfter.apiUri ||
          providerBefore !== store.settings.modelProvider
        ) {
          await store.checkApiKey();
        }
        await saveData(store.settings);
      },
      async updateModelSpecificSettings(
        provider: ModelProvider,
        settings: Partial<TTSPluginSettings>,
      ) {
        const merged = {
          ...store.settings,
          ...settings,
        };
        await store.updateSettings({
          ...merged,
          modelProvider: provider,
        });
      },
      setSpeed(speed: number): void {
        store.updateSettings({
          playbackSpeed: Math.round(speed * 20) / 20,
        });
      },
    },
    {
      settings: observable,
      apiKeyValid: observable,
      apiKeyError: observable,
      setApiKeyValidity: action,
      migrateRetiredModels: action,
      updateSettings: action,
    },
  );
  await store.migrateRetiredModels();
  store.checkApiKey();
  return store;
}

const parsePluginSettings = (toParse: unknown): TTSPluginSettings => {
  if (!toParse) {
    return { ...DEFAULT_SETTINGS };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const raw = toParse as any;
  const defaultGeminiModel =
    raw.gemini_apiKey &&
    !raw.gemini_ttsModel &&
    !isModelRetired(GEMINI_RETIREMENT_DATE)
      ? LEGACY_GEMINI_TTS_MODEL
      : DEFAULT_SETTINGS.gemini_ttsModel;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let data: any = {
    ...DEFAULT_SETTINGS,
    version: raw.version || 0,
    ...raw,
    // Do not switch a saved installation with a Gemini key implicitly.
    gemini_ttsModel: raw.gemini_ttsModel || defaultGeminiModel,
  };
  if (data.version < 1) {
    data = migrateToVersion1(data);
  }
  if (data.version < 2) {
    data = migrateToVersion2(data);
  }
  return data;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function migrateToVersion1(data: any): any {
  // extract the openai_apiKey and openai_apiBase fields
  const isCustom =
    !!data.OPENAI_API_URL && data.OPENAI_API_URL !== OPENAI_API_URL;
  return {
    ...data,
    modelProvider: isCustom ? "openaicompat" : "openai",
    openaicompat_apiKey: isCustom ? data.OPENAI_API_KEY : "",
    openaicompat_apiBase: isCustom ? data.OPENAI_API_URL : "",
    openaicompat_ttsModel: isCustom ? data.model : "",
    openaicompat_ttsVoice: isCustom ? data.ttsVoice : "",
    openai_apiKey: !isCustom
      ? data.OPENAI_API_KEY
      : DEFAULT_SETTINGS.openai_apiKey,
    openai_ttsModel: !isCustom ? data.model : DEFAULT_SETTINGS.openai_ttsModel,
    openai_ttsVoice: !isCustom
      ? data.ttsVoice
      : DEFAULT_SETTINGS.openai_ttsVoice,

    version: 1,
  };
}

// Dropped the shared fields, those can be computed dynamically,
// and added 2 new models (hume and gemini)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function migrateToVersion2(data: any): any {
  // remove shared fields
  const {
    OPENAI_API_URL, // eslint-disable-line @typescript-eslint/no-unused-vars
    OPENAI_API_KEY, // eslint-disable-line @typescript-eslint/no-unused-vars
    model, // eslint-disable-line @typescript-eslint/no-unused-vars
    ttsVoice, // eslint-disable-line @typescript-eslint/no-unused-vars
    instructions, // eslint-disable-line @typescript-eslint/no-unused-vars
    ...rest
  } = data;
  // add any fields that were missing before
  return { ...DEFAULT_SETTINGS, ...rest, version: 2 };
}

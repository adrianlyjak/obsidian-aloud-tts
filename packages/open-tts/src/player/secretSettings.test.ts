import { describe, it, expect, vi } from "vitest";
import { DEFAULT_SETTINGS } from "./TTSPluginSettings";
import {
  SecretStore,
  migrateToSecrets,
  missingSecretsFor,
  resolveSecrets,
  withoutSecretValues,
} from "./secretSettings";

function stubSecrets(initial: Record<string, string> = {}): SecretStore & {
  values: Record<string, string>;
} {
  const values = { ...initial };
  return {
    values,
    getSecret: (id) => values[id] ?? null,
    setSecret: (id, secret) => {
      values[id] = secret;
    },
    listSecrets: () => Object.keys(values),
  };
}

describe("migrateToSecrets", () => {
  it("moves a plaintext key into the keychain and records the secret's name", () => {
    const secrets = stubSecrets();
    const { settings, migrated, needsSave } = migrateToSecrets(
      { ...DEFAULT_SETTINGS, openaicompat_apiKey: "sk-or-123" },
      secrets,
    );
    expect(secrets.values).toEqual({
      "aloud-openaicompat-api-key": "sk-or-123",
    });
    expect(settings.secretNames).toEqual({
      openaicompat_apiKey: "aloud-openaicompat-api-key",
    });
    expect(migrated).toEqual(["openaicompat_apiKey"]);
    expect(needsSave).toBe(true);
  });

  it("reuses an existing secret that already holds the same key", () => {
    const secrets = stubSecrets({ openrouter: "sk-or-123" });
    const { settings } = migrateToSecrets(
      { ...DEFAULT_SETTINGS, openaicompat_apiKey: "sk-or-123" },
      secrets,
    );
    expect(settings.secretNames.openaicompat_apiKey).toEqual("openrouter");
    expect(secrets.values).toEqual({ openrouter: "sk-or-123" });
  });

  it("never overwrites a different secret that already has the default name", () => {
    const secrets = stubSecrets({ "aloud-openaicompat-api-key": "sk-old" });
    const { settings } = migrateToSecrets(
      { ...DEFAULT_SETTINGS, openaicompat_apiKey: "sk-new" },
      secrets,
    );
    expect(secrets.values["aloud-openaicompat-api-key"]).toEqual("sk-old");
    expect(settings.secretNames.openaicompat_apiKey).toEqual(
      "aloud-openaicompat-api-key-2",
    );
    expect(secrets.values["aloud-openaicompat-api-key-2"]).toEqual("sk-new");
  });

  it("preserves a synced plaintext key when secretNames points to a missing secret", () => {
    const secrets = stubSecrets();
    const { settings, migrated, needsSave } = migrateToSecrets(
      {
        ...DEFAULT_SETTINGS,
        openai_apiKey: "sk-from-older-device",
        secretNames: { openai_apiKey: "shared-openai" },
      },
      secrets,
    );
    expect(secrets.values["shared-openai"]).toEqual("sk-from-older-device");
    expect(settings.secretNames.openai_apiKey).toEqual("shared-openai");
    expect(migrated).toEqual(["openai_apiKey"]);
    expect(needsSave).toBe(true);
  });

  it("keeps the existing keychain secret and schedules a scrub when synced plaintext also exists", () => {
    const secrets = stubSecrets({ "shared-openai": "sk-keychain" });
    const { settings, migrated, needsSave } = migrateToSecrets(
      {
        ...DEFAULT_SETTINGS,
        openai_apiKey: "sk-stray-plaintext",
        secretNames: { openai_apiKey: "shared-openai" },
      },
      secrets,
    );
    expect(secrets.values["shared-openai"]).toEqual("sk-keychain");
    expect(migrated).toEqual([]);
    expect(needsSave).toBe(true);
    expect(withoutSecretValues(settings).openai_apiKey).toEqual("");
  });

  it("keeps plaintext untouched when writing to the secret store throws", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const secrets: SecretStore = {
      getSecret: () => null,
      setSecret: () => {
        throw new Error("keychain locked");
      },
      listSecrets: () => [],
    };
    const { settings, migrated, needsSave } = migrateToSecrets(
      { ...DEFAULT_SETTINGS, openai_apiKey: "sk-keep-me" },
      secrets,
    );
    expect(migrated).toEqual([]);
    expect(needsSave).toBe(false);
    expect(settings.secretNames.openai_apiKey).toBeUndefined();
    expect(withoutSecretValues(settings).openai_apiKey).toEqual("sk-keep-me");
    warn.mockRestore();
  });
});

describe("resolveSecrets and missingSecretsFor", () => {
  it("fills keys from named secrets, reports missing ones, and maps them via REGISTRY", () => {
    const secrets = stubSecrets({ openrouter: "sk-or-123" });
    const { settings, missing } = resolveSecrets(
      {
        ...DEFAULT_SETTINGS,
        secretNames: {
          openaicompat_apiKey: "openrouter",
          openai_apiKey: "aloud-openai-api-key",
          polly_secretAccessKey: "aws-secret",
        },
      },
      secrets,
    );
    expect(settings.openaicompat_apiKey).toEqual("sk-or-123");
    expect(settings.openai_apiKey).toEqual("");
    expect(missing).toEqual([
      { field: "openai_apiKey", name: "aloud-openai-api-key" },
      { field: "polly_secretAccessKey", name: "aws-secret" },
    ]);
    expect(missingSecretsFor("openai", missing)).toEqual([missing[0]]);
    expect(missingSecretsFor("polly", missing)).toEqual([missing[1]]);
    expect(missingSecretsFor("openaicompat", missing)).toEqual([]);
  });
});

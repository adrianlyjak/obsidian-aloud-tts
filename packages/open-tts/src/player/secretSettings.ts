import { REGISTRY } from "../models/registry";
import type { SecretField } from "../models/tts-model";
import type { ModelProvider, TTSPluginSettings } from "./TTSPluginSettings";

/** Where secrets are kept, e.g. Obsidian's SecretStorage (per device, not synced) */
export interface SecretStore {
  getSecret(id: string): string | null;
  setSecret(id: string, secret: string): void;
  listSecrets(): string[];
}

export interface MissingSecret {
  field: SecretField;
  name: string;
}

export function allSecretFields(): SecretField[] {
  const fields: SecretField[] = [];
  for (const model of Object.values(REGISTRY)) {
    if (model.secretFields) {
      for (const field of model.secretFields) {
        if (!fields.includes(field)) {
          fields.push(field);
        }
      }
    }
  }
  return fields;
}

export function providerSecretFields(
  provider: ModelProvider,
): readonly SecretField[] {
  return REGISTRY[provider]?.secretFields ?? [];
}

/** Normalize persisted secretNames against missing, null, or non-string entries */
export function normalizeSecretNames(
  raw: unknown,
): Partial<Record<SecretField, string>> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const normalized: Partial<Record<SecretField, string>> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "string" && value.trim()) {
      normalized[key as SecretField] = value;
    }
  }
  return normalized;
}

export function safeGetSecret(secrets: SecretStore, id: string): string | null {
  try {
    return secrets.getSecret(id);
  } catch (ex) {
    console.warn(`Failed to read secret "${id}" from secret store`, ex);
    return null;
  }
}

function safeListSecrets(secrets: SecretStore): string[] | null {
  try {
    return secrets.listSecrets();
  } catch (ex) {
    console.warn("Failed to list secrets from secret store", ex);
    return null;
  }
}

function safeSetSecret(
  secrets: SecretStore,
  id: string,
  value: string,
): boolean {
  try {
    secrets.setSecret(id, value);
    return true;
  } catch (ex) {
    console.warn(`Failed to write secret "${id}" to secret store`, ex);
    return false;
  }
}

/** The secret name a field's key is migrated to, e.g. "aloud-openai-api-key" */
export function defaultSecretName(field: SecretField): string {
  return (
    "aloud-" +
    field
      .replace(/([a-z])([A-Z])/g, "$1-$2")
      .replace(/_/g, "-")
      .toLowerCase()
  );
}

/** `base`, or `base-2`, `base-3`, ... if taken, so an existing secret is never overwritten */
function unusedSecretName(base: string, takenNames: Set<string>): string {
  let name = base;
  for (let suffix = 2; takenNames.has(name); suffix++) {
    name = `${base}-${suffix}`;
  }
  return name;
}

/**
 * Moves plaintext keys into the secret store. Each migrated field records the
 * secret's name in `secretNames`; its value stays in memory for this session.
 * Also handles mixed-device sync where an older device wrote a plaintext key
 * alongside an existing `secretNames` entry without overwriting existing secrets.
 */
export function migrateToSecrets(
  settings: TTSPluginSettings,
  secrets: SecretStore,
  fields: readonly SecretField[] = allSecretFields(),
): {
  settings: TTSPluginSettings;
  migrated: SecretField[];
  needsSave: boolean;
} {
  const listed = safeListSecrets(secrets);
  if (listed === null) {
    return { settings, migrated: [], needsSave: false };
  }
  const taken = new Set(listed);
  const secretNames = { ...settings.secretNames };
  const migrated: SecretField[] = [];
  let needsSave = false;

  const findExistingMatch = (value: string): string | undefined =>
    Array.from(taken).find((name) => safeGetSecret(secrets, name) === value);

  for (const field of fields) {
    const value = (settings[field] ?? "").trim();
    if (!value) {
      continue;
    }
    const existingName = secretNames[field];
    if (existingName) {
      // Mixed-device sync: older device wrote plaintext alongside a secret name.
      if (safeGetSecret(secrets, existingName) !== null) {
        // Keychain already holds a secret under this name; keep it and scrub plaintext.
        needsSave = true;
        continue;
      }
      // Secret name is missing on this device, so preserve the synced plaintext key in keychain.
      const matched = findExistingMatch(value);
      const targetName = matched ?? existingName;
      if (!matched) {
        if (!safeSetSecret(secrets, targetName, value)) {
          continue;
        }
        taken.add(targetName);
      }
      secretNames[field] = targetName;
      migrated.push(field);
      needsSave = true;
      continue;
    }

    // Reuse a secret that already holds this key (e.g. shared with another plugin).
    const matched = findExistingMatch(value);
    const name = matched ?? unusedSecretName(defaultSecretName(field), taken);
    if (!matched) {
      if (!safeSetSecret(secrets, name, value)) {
        // Keep plaintext intact when keychain write fails so the key is never lost.
        continue;
      }
      taken.add(name);
    }
    secretNames[field] = name;
    migrated.push(field);
    needsSave = true;
  }

  return {
    settings: { ...settings, secretNames },
    migrated,
    needsSave,
  };
}

/**
 * Fills each field that names a secret with that secret's value. Secrets live
 * per device, so a name synced from another device may be missing here.
 */
export function resolveSecrets(
  settings: TTSPluginSettings,
  secrets: SecretStore,
  fields: readonly SecretField[] = allSecretFields(),
): { settings: TTSPluginSettings; missing: MissingSecret[] } {
  const resolved = { ...settings };
  const missing: MissingSecret[] = [];
  for (const field of fields) {
    const name = settings.secretNames[field];
    if (!name) {
      continue;
    }
    const value = safeGetSecret(secrets, name);
    if (value === null) {
      resolved[field] = "";
      missing.push({ field, name });
    } else {
      resolved[field] = value;
    }
  }
  return { settings: resolved, missing };
}

/** The settings as they should be saved: credentials with a secret name are blanked */
export function withoutSecretValues(
  settings: TTSPluginSettings,
  fields: readonly SecretField[] = allSecretFields(),
): TTSPluginSettings {
  const saved = { ...settings };
  for (const field of fields) {
    if (settings.secretNames[field]) {
      saved[field] = "";
    }
  }
  return saved;
}

/** The missing secrets that `provider` needs, derived from its TTSModel declaration */
export function missingSecretsFor(
  provider: ModelProvider,
  missing: MissingSecret[],
): MissingSecret[] {
  const fields = providerSecretFields(provider);
  if (fields.length === 0) {
    return [];
  }
  return missing.filter((secret) => fields.includes(secret.field));
}

export function formatMissingSecretMessage(secretName: string): string {
  return `The keychain secret "${secretName}" isn't on this device. Add it in your keychain settings or choose another in Aloud's settings.`;
}

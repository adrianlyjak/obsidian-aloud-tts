import * as obsidian from "obsidian";
import { App } from "obsidian";
import { SecretStore } from "open-tts";
import { SecretPickerRenderer } from "@open-tts/ui";

// SecretStorage and SecretComponent arrived in Obsidian 1.11.4, after the API
// version this plugin builds against, so both are detected at runtime.

interface SecretComponentLike {
  setValue(value: string): SecretComponentLike;
  onChange(callback: (value: string | null) => unknown): SecretComponentLike;
}

type SecretComponentConstructor = new (
  app: App,
  containerEl: HTMLElement,
) => SecretComponentLike;

function secretComponentClass(): SecretComponentConstructor | undefined {
  return (
    obsidian as unknown as { SecretComponent?: SecretComponentConstructor }
  ).SecretComponent;
}

function isSecretStoreLike(value: unknown): value is SecretStore {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<SecretStore>;
  return (
    typeof candidate.getSecret === "function" &&
    typeof candidate.setSecret === "function" &&
    typeof candidate.listSecrets === "function"
  );
}

/** Obsidian's keychain when available and readable on this device */
export function obsidianSecretStore(app: App): SecretStore | undefined {
  const storage = (app as unknown as { secretStorage?: unknown }).secretStorage;
  if (!isSecretStoreLike(storage) || !secretComponentClass()) {
    return undefined;
  }
  try {
    storage.listSecrets();
  } catch (ex) {
    console.warn(
      "Obsidian SecretStorage is unavailable; falling back to plaintext settings",
      ex,
    );
    return undefined;
  }
  return storage;
}

/** Renders Obsidian's own secret picker, when this version of Obsidian has one */
export function obsidianSecretPicker(app: App): SecretPickerRenderer | null {
  const SecretComponent = secretComponentClass();
  if (!SecretComponent || !obsidianSecretStore(app)) {
    return null;
  }
  return (container, value, onChange) => {
    const component = new SecretComponent(app, container)
      .setValue(value)
      .onChange(onChange);
    return {
      update: (next) => {
        component.setValue(next);
      },
      destroy: () => {
        container.replaceChildren();
      },
    };
  };
}

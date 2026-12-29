import { afterEach, beforeEach, vi, expect } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
import { cleanup } from "@testing-library/react";

// Extend Vitest's expect with jest-dom matchers
expect.extend(matchers);

// Mock window.matchMedia which is not available in jsdom
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(), // deprecated
    removeListener: vi.fn(), // deprecated
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Provide Obsidian DOM globals and element helpers in jsdom tests
type CreateElOpts =
  | string
  | { cls?: string | string[]; attr?: Record<string, string> };

function applyElOpts(el: HTMLElement, opts?: CreateElOpts): HTMLElement {
  if (typeof opts === "string") {
    el.className = opts;
  } else if (opts) {
    if (opts.cls) {
      const classes = Array.isArray(opts.cls)
        ? opts.cls
        : opts.cls.split(/\s+/).filter(Boolean);
      el.classList.add(...classes);
    }
    if (opts.attr) {
      for (const [k, v] of Object.entries(opts.attr)) {
        el.setAttribute(k, v);
      }
    }
  }
  return el;
}

const g = globalThis as Record<string, unknown>;
g.activeDocument = document;
g.createEl = (tag: string, opts?: CreateElOpts) =>
  applyElOpts(document.createElement(tag), opts);
g.createDiv = (opts?: CreateElOpts) =>
  applyElOpts(document.createElement("div"), opts);
g.createSpan = (opts?: CreateElOpts) =>
  applyElOpts(document.createElement("span"), opts);

if (!HTMLElement.prototype.createEl) {
  (HTMLElement.prototype as unknown as Record<string, unknown>).createEl =
    function (this: HTMLElement, tag: string, opts?: CreateElOpts) {
      const el = applyElOpts(this.ownerDocument.createElement(tag), opts);
      this.appendChild(el);
      return el;
    };
}

if (!HTMLElement.prototype.createDiv) {
  (HTMLElement.prototype as unknown as Record<string, unknown>).createDiv =
    function (this: HTMLElement, opts?: CreateElOpts) {
      const el = applyElOpts(this.ownerDocument.createElement("div"), opts);
      this.appendChild(el);
      return el;
    };
}

// Clean up DOM between tests
beforeEach(() => {
  document.body.innerHTML = "";
});

afterEach(() => {
  cleanup();
});

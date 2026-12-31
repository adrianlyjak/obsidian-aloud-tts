import { describe, it, expect, vi } from "vitest";
import type { App, CachedMetadata, TFile } from "obsidian";
import { readEmbed } from "./readEmbed";

vi.mock("obsidian", () => ({
  parseLinktext: (link: string) => {
    const idx = link.indexOf("#");
    return idx === -1
      ? { path: link, subpath: "" }
      : { path: link.slice(0, idx), subpath: link.slice(idx) };
  },
  resolveSubpath: (cache: CachedMetadata, subpath: string) => {
    const entries = (
      cache as unknown as {
        subpaths?: Record<
          string,
          { start: { offset: number }; end?: { offset: number } }
        >;
      }
    ).subpaths;
    return entries?.[subpath] ?? null;
  },
}));

function mockApp(
  files: Record<
    string,
    { extension: string; content: string; cache?: Record<string, unknown> }
  >,
): App {
  return {
    metadataCache: {
      getFirstLinkpathDest: vi.fn((path: string) =>
        path in files
          ? ({
              path: `${path}.${files[path].extension}`,
              extension: files[path].extension,
            } as TFile)
          : null,
      ),
      getFileCache: vi.fn((file: TFile) => {
        const key = file.path.replace(/\.[^.]+$/, "");
        return (files[key]?.cache ?? null) as CachedMetadata | null;
      }),
    },
    vault: {
      cachedRead: vi.fn(async (file: TFile) => {
        const key = file.path.replace(/\.[^.]+$/, "");
        return files[key].content;
      }),
    },
  } as unknown as App;
}

describe("readEmbed", () => {
  it("reads a markdown note without its frontmatter and returns its path", async () => {
    const content = "---\ntitle: Note\n---\nBody text.";
    const app = mockApp({
      Target: {
        extension: "md",
        content,
        cache: {
          frontmatterPosition: { end: { offset: content.indexOf("Body") } },
        },
      },
    });
    expect(await readEmbed(app, "Target|Alias", "Host.md")).toEqual({
      text: "Body text.",
      path: "Target.md",
    });
  });

  it("slices heading and block subpaths when resolved", async () => {
    const content = "# Intro\nFirst.\n# Details\nSecond.\n# End\nLast.";
    const start = content.indexOf("# Details");
    const end = content.indexOf("# End");
    const app = mockApp({
      Target: {
        extension: "md",
        content,
        cache: {
          subpaths: {
            "#Details": { start: { offset: start }, end: { offset: end } },
          },
        },
      },
    });
    expect(await readEmbed(app, "Target#Details", "Host.md")).toEqual({
      text: "# Details\nSecond.\n",
      path: "Target.md",
    });
    expect(await readEmbed(app, "Target#Missing", "Host.md")).toBeNull();
  });

  it("returns null for missing files and non-markdown assets", async () => {
    const app = mockApp({
      Diagram: { extension: "png", content: "" },
      Paper: { extension: "pdf", content: "" },
    });
    expect(await readEmbed(app, "Missing", "Host.md")).toBeNull();
    expect(await readEmbed(app, "Diagram", "Host.md")).toBeNull();
    expect(await readEmbed(app, "Paper", "Host.md")).toBeNull();
  });
});

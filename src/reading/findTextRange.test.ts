import { describe, it, expect } from "vitest";
import { findTextRange } from "./findTextRange";

function render(html: string): HTMLElement {
  return new DOMParser().parseFromString(html, "text/html").body;
}

function find(root: HTMLElement, spoken: string, after?: Range): Range | null {
  const within = root.ownerDocument.createRange();
  within.selectNodeContents(root);
  return findTextRange(within, spoken, after);
}

describe("findTextRange", () => {
  it("finds a sentence split across inline formatting", () => {
    const root = render(
      "<p>Read the <a>linked note</a> and <b>this</b> too.</p>",
    );
    const range = find(root, "Read the linked note and this too.");
    expect(range?.toString()).toEqual("Read the linked note and this too.");
  });

  it("matches spoken text across block elements with no space between them", () => {
    const root = render(
      "<h1>First Section</h1><p>This is the first section.</p>",
    );
    const range = find(root, "First Section\n\nThis is the first section.");
    expect(range?.startContainer.parentElement?.tagName).toEqual("H1");
    expect(range?.endContainer.parentElement?.tagName).toEqual("P");
    expect(range?.toString()).toEqual(
      "First SectionThis is the first section.",
    );
  });

  it("skips embed titles and the properties panel", () => {
    const root = render(
      '<div class="embed-title">First Section</div>' +
        '<div class="metadata-container">Properties Add property</div>' +
        "<h1>First Section</h1><p>Body.</p>",
    );
    const heading = find(root, "First Section");
    expect(heading?.startContainer.parentElement?.tagName).toEqual("H1");
    expect(find(root, "Add property")).toBeNull();
  });

  it("finds callouts and lists without the marks that only the source shows", () => {
    const root = render(
      "<div>Heads up</div><p>Mind this.</p><ul><li>One</li><li>Two</li></ul>",
    );
    expect(
      find(
        root,
        "[!info]- Heads up\nMind this.\n\n- One\n- [ ] Two",
      )?.toString(),
    ).toBe("Heads upMind this.OneTwo");
  });

  it("finds a repeated sentence after an earlier match", () => {
    const root = render("<p>Say it again.</p><p>Say it again.</p>");
    const first = find(root, "Say it again.")!;
    const second = find(root, "Say it again.", first);
    expect(second?.startContainer).toBe(
      root.querySelectorAll("p")[1].firstChild,
    );
  });
});

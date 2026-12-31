import { describe, it, expect, vi, afterEach } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { autoScrollChunkIntoView, computeAutoScrollTop } from "./autoScroll";

describe("computeAutoScrollTop", () => {
  // Readable band: top=100, bottom=700 (height=600, midpoint=400, minTopY=108)
  const band = { top: 100, bottom: 700 };

  it.each([
    ["near top of screen", { top: 120, bottom: 160 }, 500, null],
    ["middle of top half", { top: 250, bottom: 320 }, 500, null],
    ["ending just above midpoint", { top: 340, bottom: 390 }, 500, null],
    ["centered on midpoint", { top: 360, bottom: 440 }, 500, null],
    [
      "center just past midpoint nudges gently back to midpoint",
      { top: 390, bottom: 480 },
      500,
      535,
    ],
    ["above top edge (clipped offscreen)", { top: 60, bottom: 130 }, 500, 195],
    ["far above viewport", { top: -300, bottom: -240 }, 1000, 330],
    [
      "starting in bottom half centers on midpoint",
      { top: 430, bottom: 490 },
      500,
      560,
    ],
    [
      "below bottom edge (offscreen) centers on midpoint",
      { top: 820, bottom: 880 },
      500,
      950,
    ],
    [
      "tall chunk that fits in band centers cleanly without clipping",
      { top: 172, bottom: 720 },
      500,
      546,
    ],
    [
      "oversized chunk taller than band keeps top inside viewport",
      { top: 380, bottom: 1100 },
      500,
      772,
    ],
    [
      "already anchored oversized chunk does not oscillate",
      { top: 108, bottom: 828 },
      500,
      null,
    ],
    ["clamped to 0 near top of document", { top: 20, bottom: 60 }, 50, 0],
    [
      "clamped to maxScrollTop near bottom",
      { top: 620, bottom: 680 },
      1800,
      2000,
    ],
  ])("handles %s", (_label, chunk, scrollTop, expected) => {
    expect(computeAutoScrollTop(band, chunk, scrollTop, 2000)).toBe(expected);
  });

  it("returns null when already at the bottom scroll limit", () => {
    expect(
      computeAutoScrollTop(band, { top: 550, bottom: 620 }, 2000, 2000),
    ).toBeNull();
  });
});

describe("autoScrollChunkIntoView", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  function createMockView({
    startTop,
    endBottom,
    scrollTop = 500,
    coordsAvailable = true,
    withNavbar = false,
  }: {
    startTop: number;
    endBottom: number;
    scrollTop?: number;
    coordsAvailable?: boolean;
    withNavbar?: boolean;
  }) {
    const leaf = document.createElement("div");
    leaf.className = "workspace-leaf-content";
    const header = document.createElement("div");
    header.className = "view-header";
    header.getBoundingClientRect = () => new DOMRect(0, 0, 390, 80);
    leaf.appendChild(header);
    document.body.appendChild(leaf);

    if (withNavbar) {
      const navbar = document.createElement("div");
      navbar.className = "mobile-navbar";
      navbar.getBoundingClientRect = () => new DOMRect(0, 740, 390, 60);
      document.body.appendChild(navbar);
    }

    const view = new EditorView({
      state: EditorState.create({ doc: "First sentence.\nSecond sentence." }),
      parent: leaf,
    });

    Object.defineProperty(view.scrollDOM, "scrollHeight", { value: 3000 });
    Object.defineProperty(view.scrollDOM, "clientHeight", { value: 800 });
    view.scrollDOM.scrollTop = scrollTop;
    view.scrollDOM.getBoundingClientRect = () => new DOMRect(0, 0, 390, 800);
    const scrollTo = vi.fn();
    view.scrollDOM.scrollTo = scrollTo;

    if (coordsAvailable) {
      view.coordsAtPos = (pos) =>
        pos === 0
          ? { top: startTop, bottom: startTop + 20, left: 0, right: 100 }
          : { top: endBottom - 20, bottom: endBottom, left: 0, right: 100 };
    } else {
      view.coordsAtPos = () => null;
      Object.defineProperty(view, "documentTop", { value: 100 });
      view.lineBlockAt = (pos) =>
        (pos === 0
          ? {
              from: 0,
              to: 15,
              top: startTop - 100,
              bottom: startTop - 80,
              height: 20,
            }
          : {
              from: 16,
              to: 32,
              top: endBottom - 120,
              bottom: endBottom - 100,
              height: 20,
            }) as ReturnType<EditorView["lineBlockAt"]>;
    }

    return { view, scrollTo };
  }

  it("does not scroll when chunk is already in the top half below the header", () => {
    const { view, scrollTo } = createMockView({
      startTop: 150,
      endBottom: 210,
    });
    const mark = vi.fn();

    autoScrollChunkIntoView(view, 0, 15, mark);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(mark).not.toHaveBeenCalled();
    view.destroy();
  });

  it("accounts for header and mobile navbar and keeps the programmatic guard alive across long smooth scrolls", () => {
    vi.useFakeTimers();
    // Band: top=80 (header), bottom=740 (navbar), height=660, midpoint=410
    // Chunk 520..580 (height 60) -> targetTopY = 410 - 30 = 380 -> 500 + (520 - 380) = 640
    const { view, scrollTo } = createMockView({
      startTop: 520,
      endBottom: 580,
      scrollTop: 500,
      withNavbar: true,
    });
    const mark = vi.fn();

    autoScrollChunkIntoView(view, 0, 15, mark);
    expect(scrollTo).toHaveBeenCalledWith({
      top: 640,
      behavior: "smooth",
    });
    expect(mark).toHaveBeenCalledTimes(1);

    // Long smooth scroll (> 1s): periodic scroll events keep refreshing the guard
    for (let i = 0; i < 6; i++) {
      vi.advanceTimersByTime(200);
      view.scrollDOM.dispatchEvent(new Event("scroll"));
    }
    expect(mark).toHaveBeenCalledTimes(7);

    // User wheel input immediately cancels the guard
    view.scrollDOM.dispatchEvent(new Event("wheel"));
    view.scrollDOM.dispatchEvent(new Event("scroll"));
    expect(mark).toHaveBeenCalledTimes(7);

    view.destroy();
  });

  it("falls back to lineBlockAt when chunk is offscreen outside the rendered DOM", () => {
    // Band: top=80, bottom=800, midpoint=440; chunk 1100..1160 (height 60) -> targetTopY=410 -> 200 + (1100 - 410) = 890
    const { view, scrollTo } = createMockView({
      startTop: 1100,
      endBottom: 1160,
      scrollTop: 200,
      coordsAvailable: false,
    });
    const mark = vi.fn();

    autoScrollChunkIntoView(view, 0, 32, mark);
    expect(scrollTo).toHaveBeenCalledWith({
      top: 890,
      behavior: "smooth",
    });
    view.destroy();
  });
});

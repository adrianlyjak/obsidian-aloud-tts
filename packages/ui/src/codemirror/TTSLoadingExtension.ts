import { RangeSetBuilder } from "@codemirror/state";
import {
  Decoration,
  DecorationSet,
  EditorView,
  PluginValue,
  ViewPlugin,
  ViewUpdate,
  WidgetType,
} from "@codemirror/view";

// Platform-specific widget factory interface
export interface LoadingWidgetFactory {
  createWidget(filename: string): HTMLElement;
  destroyWidget?(element: HTMLElement): void;
}

// Obsidian widget factory using existing createDOM
export class ObsidianLoadingWidgetFactory implements LoadingWidgetFactory {
  constructor(
    private createDOM: (props: { file: string }) => HTMLElement,
    private _destroyWidget?: (element: HTMLElement) => void,
  ) {}

  createWidget(filename: string): HTMLElement {
    return this.createDOM({ file: filename });
  }

  destroyWidget(element: HTMLElement): void {
    this._destroyWidget?.(element);
  }
}

class LoadingSpinnerWidget extends WidgetType {
  private element: HTMLElement | undefined;

  constructor(
    private filename: string,
    private widgetFactory: LoadingWidgetFactory,
  ) {
    super();
  }

  toDOM() {
    this.element = this.widgetFactory.createWidget(this.filename);
    return this.element;
  }

  destroy() {
    if (this.element) {
      this.widgetFactory.destroyWidget?.(this.element);
      this.element = undefined;
    }
  }

  ignoreEvent() {
    return true;
  }

  eq(that: LoadingSpinnerWidget) {
    return this.filename === that.filename;
  }

  updateDOM() {
    return false;
  }
}

class LoadingSpinnerExtension implements PluginValue {
  decorations: DecorationSet;

  constructor(
    view: EditorView,
    private widgetFactory: LoadingWidgetFactory,
  ) {
    this.decorations = this.createDecorations(view);
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) {
      this.decorations = this.createDecorations(update.view);
    }
  }

  createDecorations(view: EditorView): DecorationSet {
    const builder = new RangeSetBuilder<Decoration>();
    const { from, to } = view.viewport;
    const text = view.state.doc.sliceString(from, to);
    const regex = /<loading file="(.+?)" \/>/g;
    let match;

    while ((match = regex.exec(text)) !== null) {
      const start = from + match.index;
      const end = start + match[0].length;
      const filename = match[1];

      const deco = Decoration.widget({
        widget: new LoadingSpinnerWidget(filename, this.widgetFactory),
      });
      builder.add(start, end, deco);
    }

    return builder.finish();
  }
}

export function createLoadingSpinnerExtension(
  widgetFactory: LoadingWidgetFactory,
) {
  return ViewPlugin.fromClass(
    class extends LoadingSpinnerExtension {
      constructor(view: EditorView) {
        super(view, widgetFactory);
      }
    },
    {
      decorations: (v: LoadingSpinnerExtension): DecorationSet => v.decorations,
    },
  );
}

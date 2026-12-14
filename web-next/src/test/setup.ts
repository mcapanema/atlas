import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";

// Same headroom as web/: lazy routes and multi-hop query chains outlast the
// 1 s findBy* default under parallel load.
configure({ asyncUtilTimeout: 5_000 });

// jsdom does not implement matchMedia; theme and responsive code call it.
if (!window.matchMedia) {
  window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}

// Node's experimental global localStorage shadows jsdom's; give tests an
// in-memory one.
if (!window.localStorage) {
  const store = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
      clear: () => store.clear(),
      key: (index: number) => [...store.keys()][index] ?? null,
      get length() {
        return store.size;
      },
    },
  });
}

// jsdom has no ResizeObserver; charts and Radix primitives observe sizes.
class ResizeObserverStub {
  constructor(private readonly callback?: ResizeObserverCallback) {}
  // Report a fixed box on observe so recharts draws (jsdom lays nothing out).
  observe(target: Element) {
    const contentRect = {
      width: 800,
      height: 256,
      top: 0,
      left: 0,
      right: 800,
      bottom: 256,
      x: 0,
      y: 0,
    };
    this.callback?.([{ target, contentRect } as unknown as ResizeObserverEntry], this);
  }
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

// jsdom has no scrollIntoView; cmdk scrolls the highlighted item into view.
Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => {}, configurable: true });

// recharts >=3.11 sizes a chart from its container's clientWidth/clientHeight, which jsdom (no
// layout) reports as 0 everywhere: give its container the same fixed box as the stub above.
for (const [prop, size] of [
  ["clientWidth", 800],
  ["clientHeight", 256],
] as const) {
  Object.defineProperty(HTMLElement.prototype, prop, {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains("recharts-responsive-container") ? size : 0;
    },
  });
}

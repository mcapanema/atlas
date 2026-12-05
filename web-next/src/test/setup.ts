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
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

// jsdom has no scrollIntoView; cmdk scrolls the highlighted item into view.
Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => {}, configurable: true });

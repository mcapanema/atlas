/// <reference types="vite/client" />
import { expect, test } from "vitest";

const sources = import.meta.glob("./*.tsx", { query: "?raw", import: "default", eager: true });

test("figures use the two figure tokens", () => {
  const stray = /font-mono[^"]*text-(xl|2xl|3xl)|text-(xl|2xl|3xl)[^"]*font-mono/;
  const offenders = Object.entries(sources)
    .filter(([path]) => !path.includes(".test."))
    .filter(([, src]) => stray.test(src))
    .map(([path]) => path);
  expect(offenders).toEqual([]);
});

test("headings take their size from HEADING", () => {
  const literal = /<h[2-6][^>]*className="/;
  const offenders = Object.entries(sources)
    .filter(([path]) => !path.includes(".test."))
    .filter(([, src]) => literal.test(src))
    .map(([path]) => path);
  expect(offenders).toEqual([]);
});

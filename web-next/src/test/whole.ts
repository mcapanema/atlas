/**
 * A text matcher for a figure whose letters sit in their own span ("17 Dec 2026", "3d"):
 * the innermost element whose whole text is `text`, as the reader sees it.
 */
export function whole(text: string | RegExp) {
  const is = (s: string | null) =>
    s !== null && (typeof text === "string" ? s === text : text.test(s));
  return (_: string, el: Element | null) =>
    el !== null && is(el.textContent) && ![...el.children].some((c) => is(c.textContent));
}

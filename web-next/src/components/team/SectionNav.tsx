import { useEffect, useState } from "react";

/**
 * The section nearest the top of the page: the topmost id the observer
 * reports as in view. Null until one is, and always null without the API.
 */
function useActiveSection(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join(",");
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const order = key.split(",");
    const inView = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) inView.add(e.target.id);
          else inView.delete(e.target.id);
        }
        setActive(order.find((id) => inView.has(id)) ?? null);
      },
      { rootMargin: "-64px 0px -60% 0px" },
    );
    for (const id of order) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [key]);
  return active;
}

/** In-page links to the team page's sections; each `id` is an anchor the page defines. */
export function SectionNav({ sections }: { sections: { id: string; label: string }[] }) {
  const active = useActiveSection(sections.map((s) => s.id));
  return (
    <nav aria-label="Sections" className="sticky top-0 z-10 bg-background py-2">
      <ul className="flex flex-nowrap gap-x-4 overflow-x-auto text-sm sm:flex-wrap sm:gap-y-1 sm:overflow-visible max-sm:scrollbar-none max-sm:mask-r-from-85%">
        {sections.map((s) => (
          <li key={s.id} className="shrink-0">
            <a
              href={`#${s.id}`}
              aria-current={active === s.id ? "location" : undefined}
              className={`inline-flex min-h-11 items-center underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-inset sm:min-h-0 ${active === s.id ? "font-medium text-foreground" : "text-muted-foreground"}`}
            >
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

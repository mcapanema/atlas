/** In-page links to the team page's sections; each `id` is an anchor the page defines. */
export function SectionNav({ sections }: { sections: { id: string; label: string }[] }) {
  return (
    <nav aria-label="Sections" className="sticky top-0 z-10 bg-background py-2">
      <ul className="flex flex-nowrap gap-x-4 overflow-x-auto text-sm sm:flex-wrap sm:gap-y-1 sm:overflow-visible">
        {sections.map((s) => (
          <li key={s.id} className="shrink-0">
            <a
              href={`#${s.id}`}
              className="inline-flex min-h-11 items-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-inset sm:min-h-0"
            >
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

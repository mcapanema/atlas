/** In-page links to the team page's sections; each `id` is an anchor the page defines. */
export function SectionNav({ sections }: { sections: { id: string; label: string }[] }) {
  return (
    <nav aria-label="Sections" className="sticky top-0 z-10 bg-background py-2">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {sections.map((s) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              className="inline-flex min-h-11 items-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline sm:min-h-0"
            >
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

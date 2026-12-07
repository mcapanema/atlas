import type { ReactNode } from "react";

import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { HelpLabel } from "./HelpLabel";

/** A titled group of cards: an h2 over cards that are h3. `id` makes it a link target. */
export function ChartGroup({
  title,
  id,
  children,
}: {
  title: string;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-label={title} className="flex scroll-mt-4 flex-col gap-4">
      <h2 className="text-base font-medium">{title}</h2>
      {children}
    </section>
  );
}

/**
 * A titled section card: the title (an h2, or an h3 inside a ChartGroup) has its
 * definition on hover and focus; `description` is the same idea in one visible line.
 */
export function ChartCard({
  title,
  help,
  description,
  window,
  level = 2,
  className,
  children,
}: {
  title: string;
  help: string[];
  description?: string;
  /** The period the card covers ("30d", a range, "Now"), as a chip after the title. */
  window?: string;
  level?: 2 | 3;
  className?: string;
  children: ReactNode;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <section aria-label={title} className={cn("min-w-0", className)}>
      <Card>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Heading className="text-sm font-medium">
              <HelpLabel label={title} help={help} />
            </Heading>
            {window ? <Badge variant="outline">{window}</Badge> : null}
          </div>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
          {children}
        </CardContent>
      </Card>
    </section>
  );
}

/** What stands in for a chart with nothing honest to draw: a sentence, never bare axes. */
export function ChartEmpty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

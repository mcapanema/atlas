import type { ReactNode } from "react";

import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { HelpLabel } from "./HelpLabel";

/** A titled group of cards: an h2 (or h3 inside another group) over its cards. `id` makes it a link target. */
/** A page section's h2: one step above the 14px card titles. */
export function SectionHeading({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className="text-lg font-semibold tracking-tight">
      {children}
    </h2>
  );
}

export function ChartGroup({
  title,
  id,
  level = 2,
  description,
  children,
}: {
  title: string;
  id?: string;
  description?: string;
  level?: 2 | 3;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-label={title} className="flex scroll-mt-16 flex-col gap-4">
      {level === 2 ? (
        <SectionHeading>{title}</SectionHeading>
      ) : (
        <h3 className="text-base font-medium">{title}</h3>
      )}
      {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      {children}
    </section>
  );
}

/**
 * A titled section card: the title (an h3 by default, an h4 inside a nested ChartGroup) has its
 * definition on hover and focus; `description` is the same idea in one visible line.
 */
export function ChartCard({
  title,
  help,
  description,
  window,
  level = 3,
  className,
  children,
}: {
  title: string;
  help: string[];
  description?: string;
  /** The period the card covers ("30d", a range, "Now"), as a chip after the title. */
  window?: string;
  level?: 2 | 3 | 4;
  className?: string;
  children: ReactNode;
}) {
  const Heading = `h${level}` as const;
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

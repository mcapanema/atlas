import type { ReactNode } from "react";

import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { InfoButton, type Help } from "./InfoButton";

/** One class per heading level, so the same level reads at the same size on every card. */
// eslint-disable-next-line react-refresh/only-export-components -- a constant of class names shared with FlowFigures; it holds no state a hot reload could lose
export const HEADING = {
  2: "text-lg font-semibold tracking-tight",
  3: "text-base font-medium",
  4: "text-sm font-medium",
} as const;

/** A page section's h2: one step above the 14px card titles. */
export function SectionHeading({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className={HEADING[2]}>
      {children}
    </h2>
  );
}

/** A titled group of cards: an h2 (or h3 inside another group) over its cards. `id` makes it a link target. */
export function ChartGroup({
  title,
  id,
  level = 2,
  description,
  help,
  window,
  children,
}: {
  title: string;
  id?: string;
  description?: string;
  /** The title's definition, behind an info button like a card's. */
  help?: readonly Help[];
  /** The period the group covers, as a chip after the title. */
  window?: string;
  level?: 2 | 3;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-label={title} className="flex scroll-mt-16 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {level === 2 ? (
          <SectionHeading>{title}</SectionHeading>
        ) : (
          <h3 className={HEADING[3]}>{title}</h3>
        )}
        {help ? <InfoButton label={title} help={help} /> : null}
        {window ? <Badge variant="outline">{window}</Badge> : null}
      </div>
      {description ? (
        <p className="text-sm text-pretty text-muted-foreground">{description}</p>
      ) : null}
      {children}
    </section>
  );
}

/**
 * A titled section card: the title (an h3 by default, an h4 inside a nested ChartGroup) has its
 * definition behind an info button; `description` is the same idea in one visible line.
 */
export function ChartCard({
  title,
  id,
  help,
  description,
  window,
  level = 3,
  className,
  children,
}: {
  title: string;
  /** Makes the card a link target, clear of the sticky section nav. */
  id?: string;
  help: readonly Help[];
  description?: string;
  /** The period the card covers ("30d", a range, "Now"), as a chip after the title. */
  window?: string;
  level?: 2 | 3 | 4;
  className?: string;
  children: ReactNode;
}) {
  const Heading = `h${level}` as const;
  return (
    <section id={id} aria-label={title} className={cn("min-w-0", id && "scroll-mt-16", className)}>
      <Card>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Heading className={HEADING[level]}>{title}</Heading>
            {/* No icon when the help is only the line already shown under the title. */}
            {help.length === 1 && help[0] === description ? null : (
              <InfoButton label={title} help={help} />
            )}
            {window ? <Badge variant="outline">{window}</Badge> : null}
          </div>
          {description ? (
            <p className="text-sm text-pretty text-muted-foreground">{description}</p>
          ) : null}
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

import type { ReactNode } from "react";

import { cn } from "cn";

import { Card, CardContent } from "@/components/ui/card";
import { HelpLabel } from "./HelpLabel";

/** A titled group of cards: an h2 over cards that are h3. */
export function ChartGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-4">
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
  level = 2,
  className,
  children,
}: {
  title: string;
  help: string[];
  description?: string;
  level?: 2 | 3;
  className?: string;
  children: ReactNode;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <section aria-label={title} className={cn("min-w-0", className)}>
      <Card>
        <CardContent className="flex flex-col gap-3">
          <Heading className="text-sm font-medium">
            <HelpLabel label={title} help={help} />
          </Heading>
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

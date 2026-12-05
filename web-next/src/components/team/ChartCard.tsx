import type { ReactNode } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { HelpLabel } from "./HelpLabel";

/** A titled section card: the title is an h2 with its definition on hover and focus. */
export function ChartCard({
  title,
  help,
  children,
}: {
  title: string;
  help: string[];
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <Card>
        <CardContent className="flex flex-col gap-3">
          <h2 className="text-sm font-medium">
            <HelpLabel label={title} help={help} />
          </h2>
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

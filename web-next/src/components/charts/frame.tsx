import { cloneElement, type ReactElement } from "react";

import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import type { XDomain } from "@/lib/chartData";

/**
 * The shell every chart shares: a labelled image region at one height. The
 * x-domain and axis kind are exposed as data so two charts of a section can be
 * seen to share a window, and a bucketed chart to draw bands, not a time scale.
 */
export function Frame({
  label,
  config,
  xKind,
  domain,
  children,
}: {
  label: string;
  config: ChartConfig;
  xKind: "time" | "category";
  domain?: XDomain;
  children: ReactElement<{ accessibilityLayer?: boolean }>;
}) {
  return (
    <ChartContainer
      config={config}
      role="img"
      aria-label={label}
      data-x-kind={xKind}
      data-x-domain={domain?.join(",")}
      className="aspect-auto h-72 w-full"
    >
      {/* The frame is the labelled image; Recharts' own layer would add role="application"
          inside it and switch screen readers into application mode on every chart. */}
      {cloneElement(children, { accessibilityLayer: false })}
    </ChartContainer>
  );
}

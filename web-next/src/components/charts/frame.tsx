import type { ReactElement } from "react";

import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import type { XDomain } from "@/lib/chartData";

/**
 * The shell every chart shares: a labelled image region at one height. The
 * x-domain is exposed as data so two charts of a section can be seen to share it.
 */
export function Frame({
  label,
  config,
  domain,
  children,
}: {
  label: string;
  config: ChartConfig;
  domain?: XDomain;
  children: ReactElement;
}) {
  return (
    <ChartContainer
      config={config}
      role="img"
      aria-label={label}
      data-x-domain={domain?.join(",")}
      className="aspect-auto h-64 w-full"
    >
      {children}
    </ChartContainer>
  );
}

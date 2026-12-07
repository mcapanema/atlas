import { useId } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * A figure's label with its definition on hover and on keyboard focus. The
 * trigger is a focusable span (the diagram's pattern), so it is tabbable.
 * `focusable={false}` drops the tab stop (a page of stat labels is a tab
 * trap) and hands the definition to screen readers through aria-describedby.
 */
export function HelpLabel({
  label,
  help,
  focusable = true,
}: {
  label: string;
  help: string[];
  focusable?: boolean;
}) {
  const descId = useId();
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              tabIndex={focusable ? 0 : undefined}
              aria-describedby={focusable ? undefined : descId}
              className="cursor-help underline decoration-muted-foreground/50 decoration-dotted underline-offset-4"
            />
          }
        >
          {label}
        </TooltipTrigger>
        <TooltipContent>
          <div className="flex flex-col gap-1">
            {help.map((h) => (
              <p key={h}>{h}</p>
            ))}
          </div>
        </TooltipContent>
      </Tooltip>
      {focusable ? null : (
        <span id={descId} aria-hidden="true" className="sr-only">
          {help.join(" ")}
        </span>
      )}
    </>
  );
}

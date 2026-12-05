import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * A figure's label with its definition on hover and on keyboard focus. The
 * trigger is a focusable span (the diagram's pattern), so it is tabbable.
 */
export function HelpLabel({ label, help }: { label: string; help: string[] }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            tabIndex={0}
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
  );
}

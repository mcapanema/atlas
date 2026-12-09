import { Info } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIsMobile } from "@/components/ui/use-mobile";

/** One paragraph of help: plain text, or a term and its definition ("P85 finish: …"). */
export type Help = string | readonly [term: string, text: string];

/**
 * A label's definition, opened by click, tap or Enter: hover-only help never reaches a phone.
 * One per card: a card's sub-figures are defined here as named paragraphs, not by icons of
 * their own. It opens beside the button so it doesn't cover the figure it explains.
 */
export function InfoButton({ label, help }: { label: string; help: readonly Help[] }) {
  const phone = useIsMobile();
  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="ghost" size="icon-xs" aria-label={`About ${label}`} />}
      >
        <Info />
      </PopoverTrigger>
      <PopoverContent
        aria-label={label}
        // Beside the button; on a phone neither side has room, so below it.
        side={phone ? "bottom" : "right"}
        align="start"
        className="max-w-xs"
      >
        {help.map((h) =>
          typeof h === "string" ? (
            <p key={h} className="text-sm">
              {h}
            </p>
          ) : (
            <p key={h[0]} className="text-sm">
              <span className="font-medium">{h[0]}:</span> {h[1]}
            </p>
          ),
        )}
      </PopoverContent>
    </Popover>
  );
}

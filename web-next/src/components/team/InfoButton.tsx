import { Info } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** A label's definition, opened by click, tap or Enter: hover-only help never reaches a phone. */
export function InfoButton({ label, help }: { label: string; help: string[] }) {
  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="ghost" size="icon-xs" aria-label={`About ${label}`} />}
      >
        <Info />
      </PopoverTrigger>
      <PopoverContent aria-label={label} className="max-w-xs">
        {help.map((h) => (
          <p key={h} className="text-sm">
            {h}
          </p>
        ))}
      </PopoverContent>
    </Popover>
  );
}

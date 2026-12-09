import { Info } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/components/ui/use-mobile";

/** One paragraph of help: plain text, or a term and its definition ("P85 finish: …"). */
export type Help = string | readonly [term: string, text: string];

function Paragraphs({ help }: { help: readonly Help[] }) {
  return help.map((h) =>
    typeof h === "string" ? (
      <p key={h} className="text-sm">
        {h}
      </p>
    ) : (
      <p key={h[0]} className="text-sm">
        <span className="font-medium">{h[0]}:</span> {h[1]}
      </p>
    ),
  );
}

/**
 * A label's definition, opened by click, tap or Enter: hover-only help never reaches a phone.
 * One per card: a card's sub-figures are defined here as named paragraphs, not by icons of
 * their own. On desktop it opens beside the button, so it doesn't cover the figure it explains;
 * on a phone neither side has room and a popover flips over the figure, so it is a bottom sheet.
 */
export function InfoButton({ label, help }: { label: string; help: readonly Help[] }) {
  const phone = useIsMobile();
  const trigger = <Button variant="ghost" size="icon-xs" aria-label={`About ${label}`} />;
  if (phone) {
    return (
      <Sheet>
        <SheetTrigger render={trigger}>
          <Info />
        </SheetTrigger>
        <SheetContent side="bottom" aria-label={label}>
          <SheetHeader>
            <SheetTitle>{label}</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-2 px-4 pb-4">
            <Paragraphs help={help} />
          </div>
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover>
      <PopoverTrigger render={trigger}>
        <Info />
      </PopoverTrigger>
      <PopoverContent aria-label={label} side="right" align="start" className="max-w-xs">
        <Paragraphs help={help} />
      </PopoverContent>
    </Popover>
  );
}

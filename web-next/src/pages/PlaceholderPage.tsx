import { useLocation } from "react-router-dom";

import { buttonVariants } from "@/components/ui/button";
import { classicHref, TITLES } from "@/lib/nav";

/** Stands in for a page not rebuilt yet; the classic page still has it. */
export function PlaceholderPage() {
  const { pathname, search } = useLocation();
  const title = TITLES[pathname.split("/")[1] ?? ""];
  return (
    <section className="flex max-w-prose flex-col items-start gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">{title ?? "Page not found"}</h1>
      <p className="text-muted-foreground">
        {title ? "This page isn't in the new UI yet." : "There is nothing at this address."}
      </p>
      <a href={classicHref(pathname, search)} className={buttonVariants({ variant: "outline" })}>
        Open in classic UI
      </a>
    </section>
  );
}

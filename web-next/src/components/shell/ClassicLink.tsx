import { ExternalLink } from "lucide-react";
import { useLocation } from "react-router-dom";

import { buttonVariants } from "@/components/ui/button";
import { classicHref } from "@/lib/nav";

/** The same page in the classic UI, for comparing the two while both exist. */
export function ClassicLink() {
  const { pathname, search } = useLocation();
  return (
    <a
      href={classicHref(pathname, search)}
      className={buttonVariants({ variant: "ghost", size: "sm" })}
    >
      <ExternalLink />
      Open in classic UI
    </a>
  );
}

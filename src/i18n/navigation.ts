import { createElement, forwardRef, type ComponentProps } from "react";
import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

const nav = createNavigation(routing);

// Every page on the site is rendered on demand (the layout reads the
// member's session), so a link that prefetches costs a server invocation
// for the proxy, the session lookup and a layout render. A Library page
// carries 40 to 60 links and a browser prefetches each one as it scrolls
// into view, which multiplies one page view into dozens of invocations
// against the Vercel Hobby CPU and invocation allowance. Links therefore
// do not prefetch unless a caller asks for it with prefetch={true}.
export const Link = forwardRef<
  HTMLAnchorElement,
  ComponentProps<typeof nav.Link>
>(function Link({ prefetch = false, ...props }, ref) {
  return createElement(nav.Link, { prefetch, ...props, ref });
});

export const { redirect, usePathname, useRouter, getPathname } = nav;

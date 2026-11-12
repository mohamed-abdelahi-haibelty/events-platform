"use client";

import { type ComponentProps, type ComponentType, useEffect, useState } from "react";

import type { Toaster as ToasterComponent } from "@/components/ui/sonner";
import { reportError } from "@/lib/errors/report";

type ToasterProps = ComponentProps<typeof ToasterComponent>;

/**
 * The toast region, mounted once in the root layout. The toast library is imported
 * after the page is interactive, so it is not part of every page's first load.
 */
export function LazyToaster(props: ToasterProps) {
  const [Toaster, setToaster] = useState<ComponentType<ToasterProps>>();

  useEffect(() => {
    let isMounted = true;
    import("@/components/ui/sonner").then(
      (module) => {
        if (isMounted) setToaster(() => module.Toaster);
      },
      // Without the toaster, toasts are not shown; forms still confirm in place.
      (error: unknown) => reportError(error),
    );
    return () => {
      isMounted = false;
    };
  }, []);

  return Toaster ? <Toaster {...props} /> : null;
}

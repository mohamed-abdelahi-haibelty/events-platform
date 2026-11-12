"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "@/lib/utils";

/** 52×32 track: success when on, on-primary-muted when off; 24px white knob, 4px inset. */
function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer group/switch relative inline-flex h-8 w-13 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors duration-180 outline-none after:absolute after:-inset-y-1.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-checked:bg-success data-unchecked:bg-on-primary-muted data-disabled:cursor-not-allowed data-disabled:opacity-40",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-6 rounded-full bg-card transition-transform duration-180 ease-out-soft data-checked:translate-x-5 rtl:data-checked:-translate-x-5"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };

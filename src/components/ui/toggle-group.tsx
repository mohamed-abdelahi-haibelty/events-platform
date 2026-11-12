"use client";

import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import { cn } from "@/lib/utils";
import * as React from "react";

import { ChipCheck, toggleVariants, type ToggleVariantProps } from "@/components/ui/toggle";

type ChipContext = Required<Pick<ToggleVariantProps, "surface">> & {
  selection: "single" | "multiple";
};

const ToggleGroupContext = React.createContext<ChipContext>({
  surface: "canvas",
  selection: "single",
});

/**
 * A chip row. `scroll` makes it one line that scrolls sideways without a scrollbar
 * (filter chips); otherwise chips wrap (interests).
 */
function ToggleGroup({
  className,
  surface = "canvas",
  multiple = false,
  scroll = false,
  children,
  ...props
}: ToggleGroupPrimitive.Props &
  Pick<ToggleVariantProps, "surface"> & {
    scroll?: boolean;
  }) {
  const value = React.useMemo<ChipContext>(
    () => ({ surface: surface ?? "canvas", selection: multiple ? "multiple" : "single" }),
    [surface, multiple],
  );
  return (
    <ToggleGroupPrimitive
      data-slot="toggle-group"
      multiple={multiple}
      className={cn(
        "flex gap-2",
        scroll ? "scrollbar-none flex-nowrap overflow-x-auto py-1" : "flex-wrap",
        className,
      )}
      {...props}
    >
      <ToggleGroupContext.Provider value={value}>{children}</ToggleGroupContext.Provider>
    </ToggleGroupPrimitive>
  );
}

function ToggleGroupItem({ className, children, ...props }: TogglePrimitive.Props) {
  const { surface, selection } = React.useContext(ToggleGroupContext);
  return (
    <TogglePrimitive
      data-slot="toggle-group-item"
      className={cn(toggleVariants({ surface, selection }), className)}
      {...props}
    >
      {selection === "multiple" ? <ChipCheck /> : null}
      {children}
    </TogglePrimitive>
  );
}

export { ToggleGroup, ToggleGroupItem };

import type { ReactNode } from "react";
import { OrganizerGate } from "@/features/organizers/components/workspace";

export default function OrganizerWorkspaceLayout({ children }: { children: ReactNode }) {
  return <OrganizerGate>{children}</OrganizerGate>;
}

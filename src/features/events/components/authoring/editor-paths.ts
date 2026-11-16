import type { EditorStep } from "../../schemas";

/** Which workspace the editor runs in: an organizer's events or the platform's added events. */
export type EditorArea = "organizer" | "admin";

/** The editor's address of one step, in a workspace. */
export function editorHref(area: EditorArea, id: string, step: EditorStep) {
  return {
    pathname:
      area === "admin" ? ("/admin/events/[id]" as const) : ("/organizer/events/[id]" as const),
    params: { id },
    query: { step },
  };
}

"use client";

import { createContext, use, type ReactNode } from "react";

import type { EditorStep } from "../../schemas";
import { editorHref, type EditorArea } from "./editor-paths";

const EditorAreaContext = createContext<EditorArea>("organizer");

export function EditorAreaProvider({ area, children }: { area: EditorArea; children: ReactNode }) {
  return <EditorAreaContext value={area}>{children}</EditorAreaContext>;
}

/** Step addresses in the workspace the editor was opened from. */
export function useEditorHref() {
  const area = use(EditorAreaContext);
  return (id: string, step: EditorStep) => editorHref(area, id, step);
}

/** The workspace the editor was opened from, for wording that differs between them. */
export const useEditorArea = () => use(EditorAreaContext);

/** The event list of the workspace the editor was opened from (where "Annuler" leads). */
export function useEditorListHref() {
  return use(EditorAreaContext) === "admin" ? "/admin/events" : "/organizer/events";
}

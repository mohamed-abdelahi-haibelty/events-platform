"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

/** What a section tells the page: how to save it and whether it must. */
export type SectionHandle = { save: (quiet: boolean) => Promise<boolean>; isDirty: () => boolean };

type SectionsApi = {
  autosave: boolean;
  register: (key: string, handle: SectionHandle) => () => void;
  report: (key: string, state: SaveState) => void;
  /** Saves every section with changes; true when all of them are saved. */
  saveAll: () => Promise<boolean>;
  /** Whether a required field is still empty in the saved listing. */
  isMissing: (field: string) => boolean;
};

export const SectionsContext = createContext<SectionsApi | null>(null);

/** The page a section belongs to; null for a form that stands alone and saves itself. */
export const useSectionsPage = () => use(SectionsContext);

export function useStepPage() {
  const api = use(SectionsContext);
  if (!api) throw new Error("A section is rendered outside its step page");
  return api;
}

/** One line for the whole page: the most pressing state among its sections. */
function overall(states: Iterable<SaveState>): SaveState {
  const all = new Set(states);
  for (const state of ["error", "saving", "dirty", "saved"] as const)
    if (all.has(state)) return state;
  return "idle";
}

const NONE: readonly string[] = [];

/**
 * The sections of one page, each saved by its own action but reported and saved
 * together. The browser asks before closing a page with unsaved changes.
 */
export function useSections(autosave: boolean, missingFields: readonly string[] = NONE) {
  const sections = useRef(new Map<string, SectionHandle>());
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const [busy, setBusy] = useState(false);

  const register = useCallback((key: string, handle: SectionHandle) => {
    sections.current.set(key, handle);
    return () => void sections.current.delete(key);
  }, []);
  const report = useCallback(
    (key: string, state: SaveState) =>
      setStates((current) => (current[key] === state ? current : { ...current, [key]: state })),
    [],
  );
  const saveAll = useCallback(async () => {
    setBusy(true);
    let saved = true;
    // A snapshot: the sections present now (the map may change while saving).
    for (const section of [...sections.current.values()])
      if (section.isDirty()) saved = (await section.save(false)) && saved;
    setBusy(false);
    return saved;
  }, []);
  const isMissing = useCallback((field: string) => missingFields.includes(field), [missingFields]);
  const api = useMemo(
    () => ({ autosave, register, report, saveAll, isMissing }),
    [autosave, register, report, saveAll, isMissing],
  );

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if ([...sections.current.values()].some((section) => section.isDirty()))
        event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  return { api, state: overall(Object.values(states)), busy };
}

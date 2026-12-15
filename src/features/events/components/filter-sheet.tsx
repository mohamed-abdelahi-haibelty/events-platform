"use client";

import { SlidersHorizontalIcon, XIcon } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

import { Spinner, useBusyRegion } from "@/components/link-pending";
import { useRouter } from "@/lib/i18n/navigation";

import {
  CALENDAR_RESULTS_ID,
  FILTERS_FORM_ID,
  filterNamesInQuery,
  formEntriesToQuery,
} from "../lib/calendar-form";

export const FILTERS_PANEL_ID = "filters";
const DESKTOP = "(min-width: 1024px)";

type Props = {
  /** The calendar's localised path: the form's GET target without JavaScript. */
  action: string;
  /**
   * The calendar without filters (keeps the view): its localised address, and its query
   * for navigating in place. Absent when nothing is filtered: there is nothing to reset.
   */
  reset?: { href: string; query: Record<string, string | string[]> } | undefined;
  /** The search field, which belongs to the form (`FILTERS_FORM_ID`) but stands above the list. */
  search: ReactNode;
  /** The filters of the address as text: the form follows it when a link changes it. */
  state: string;
  /** Where the sheet's close link lands without JavaScript. */
  closeHref: string;
  labels: { open: string; title: string; close: string; reset: string; apply: string };
  /**
   * Button classes, built on the server: the class helpers would add a class-merging
   * library to this island's bundle on a public page.
   */
  buttonClasses: { toggle: string; close: string; apply: string };
  children: ReactNode;
};

const subscribeNever = () => () => undefined;

/**
 * The filter form. Without JavaScript it is a GET form (opened on phones by its
 * `#filters` link). With it, the form navigates in place: on phones it is a bottom
 * sheet applied by its button, on desktop each change applies at once.
 */
export function FilterSheet({
  action,
  reset,
  search,
  state,
  closeHref,
  labels,
  buttonClasses,
  children,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // The results stay dimmed until the filtered list has arrived.
  const [applying, startApplying] = useTransition();
  useBusyRegion(CALENDAR_RESULTS_ID, applying);
  const toggleRef = useRef<HTMLAnchorElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const shownState = useRef(state);
  // A removed chip, "Clear all" or the back button changes the address, not the fields
  // the reader already touched: bring them back to what the page shows.
  useEffect(() => {
    if (shownState.current === state) return;
    shownState.current = state;
    formRef.current?.reset();
  }, [state]);
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );

  function show() {
    setOpen(true);
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => titleRef.current?.focus());
  }

  function hide(returnFocus = true) {
    setOpen(false);
    document.body.style.overflow = "";
    if (window.location.hash === `#${FILTERS_PANEL_ID}`)
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (returnFocus) toggleRef.current?.focus();
  }

  function apply(form: HTMLFormElement) {
    const data = new FormData(form);
    // Dates left in the hidden fields of a range that is no longer chosen.
    if (!data.has("date")) {
      data.delete("from");
      data.delete("to");
    }
    const query = formEntriesToQuery(data.entries());
    void import("@/lib/analytics/track").then(({ track }) =>
      track("events_filtered", { filters: filterNamesInQuery(query) }),
    );
    const desktop = window.matchMedia(DESKTOP).matches;
    hide(false);
    startApplying(() => router.push({ pathname: "/events", query }, { scroll: !desktop }));
  }

  function onReset(event: MouseEvent<HTMLAnchorElement>) {
    if (!reset || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    const desktop = window.matchMedia(DESKTOP).matches;
    if (desktop) titleRef.current?.focus();
    else hide();
    startApplying(() =>
      router.push({ pathname: "/events", query: reset.query }, { scroll: !desktop }),
    );
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    apply(event.currentTarget);
  }

  function onChange(event: ChangeEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const target = event.target;
    // Picking a date (typed, or from the date picker's hidden input) means a custom range.
    if (target instanceof HTMLInputElement && target.type === "date" && target.value) {
      const custom = form.querySelector<HTMLInputElement>('input[name="date"][value="custom"]');
      if (custom) custom.checked = true;
    }
    if (window.matchMedia(DESKTOP).matches) apply(form);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Keys from a popover rendered in a portal (the date picker) bubble here through
    // React; Escape there closes the popover only.
    if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
    if (open && event.key === "Escape") hide();
  }

  return (
    <>
      <div className="flex items-center gap-2 lg:col-start-2 lg:row-start-2">
        {search}
        <a
          ref={toggleRef}
          href={`#${FILTERS_PANEL_ID}`}
          aria-controls={FILTERS_PANEL_ID}
          aria-expanded={hydrated ? open : undefined}
          onClick={(event) => {
            event.preventDefault();
            show();
          }}
          className={`${buttonClasses.toggle} lg:hidden`}
        >
          {applying ? <Spinner /> : <SlidersHorizontalIcon aria-hidden />}
          {labels.open}
        </a>
      </div>
      {open ? (
        <div
          aria-hidden
          onClick={() => hide()}
          className="fixed inset-0 z-40 bg-foreground/40 lg:hidden"
        />
      ) : null}
      <div
        id={FILTERS_PANEL_ID}
        data-open={open ? "" : undefined}
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        aria-labelledby={`${FILTERS_PANEL_ID}-title`}
        onKeyDown={onKeyDown}
        className="hidden lg:sticky lg:top-4 lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:flex lg:flex-col lg:self-start lg:rounded-lg lg:bg-card max-lg:sheet-open:fixed max-lg:sheet-open:inset-x-0 max-lg:sheet-open:bottom-0 max-lg:sheet-open:z-50 max-lg:sheet-open:flex max-lg:sheet-open:max-h-[88dvh] max-lg:sheet-open:flex-col max-lg:sheet-open:rounded-t-xl max-lg:sheet-open:bg-card max-lg:sheet-open:shadow-popover"
      >
        <span
          aria-hidden
          className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-muted lg:hidden"
        />
        <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2 lg:px-4.5 lg:pt-4.5">
          <h2
            ref={titleRef}
            id={`${FILTERS_PANEL_ID}-title`}
            tabIndex={-1}
            className="font-display text-h2 outline-none lg:text-lg"
          >
            {labels.title}
          </h2>
          {reset ? (
            <a
              href={reset.href}
              onClick={onReset}
              className="hidden min-h-11 items-center text-small font-bold underline underline-offset-4 lg:-my-3 lg:inline-flex"
            >
              {labels.reset}
            </a>
          ) : null}
          <a
            href={closeHref}
            aria-label={labels.close}
            onClick={(event) => {
              event.preventDefault();
              hide();
            }}
            className={`${buttonClasses.close} bg-muted lg:hidden`}
          >
            <XIcon aria-hidden />
          </a>
        </div>
        <form
          ref={formRef}
          id={FILTERS_FORM_ID}
          method="get"
          action={action}
          onSubmit={onSubmit}
          onChange={onChange}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 lg:px-4.5 lg:pb-4.5">
            {children}
          </div>
          <div
            className={`flex items-center justify-between gap-3 border-t border-border px-4 py-3 lg:px-5 ${hydrated ? "lg:hidden" : ""}`}
          >
            {reset ? (
              <a
                href={reset.href}
                onClick={onReset}
                className="inline-flex min-h-11 items-center text-small font-bold underline underline-offset-4 lg:hidden"
              >
                {labels.reset}
              </a>
            ) : null}
            <button type="submit" className={`${buttonClasses.apply} flex-1 lg:flex-none`}>
              {labels.apply}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}

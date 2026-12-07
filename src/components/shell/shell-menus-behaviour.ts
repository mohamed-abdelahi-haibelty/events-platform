import type { Locale } from "@/lib/config";

const OPEN_MENUS = "details[data-menu][open]";

function openMenus() {
  return document.querySelectorAll<HTMLDetailsElement>(OPEN_MENUS);
}

/** "Se déconnecter": loads the sign-out code on the click, then leaves the page. */
async function signOutFrom(button: HTMLButtonElement) {
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  let error: string | undefined;
  try {
    const { signOut } = await import("@/features/auth/lib/sign-out");
    error = await signOut(document.documentElement.lang as Locale, false);
  } catch {
    error = button.dataset.signOutError;
  }
  if (!error) return;
  button.disabled = false;
  button.removeAttribute("aria-busy");
  const alert = button.nextElementSibling;
  if (alert instanceof HTMLElement) {
    alert.textContent = error;
    alert.hidden = false;
  }
}

function onKey(event: KeyboardEvent) {
  if (event.key !== "Escape") return;
  for (const menu of openMenus()) {
    menu.open = false;
    menu.querySelector("summary")?.focus();
  }
}

function onPointer(event: PointerEvent) {
  for (const menu of openMenus()) if (!menu.contains(event.target as Node)) menu.open = false;
}

function onClick(event: MouseEvent) {
  const target = event.target as Element;
  const button = target.closest?.("button[data-sign-out]");
  if (button instanceof HTMLButtonElement) {
    if (!button.disabled) void signOutFrom(button);
    return;
  }
  // A link in a menu leaves for another page (or another part of this one): close it.
  const menu = target.closest?.("a")?.closest<HTMLDetailsElement>(OPEN_MENUS);
  if (menu) menu.open = false;
}

/** Adds the menus' listeners to the document; returns their removal. */
export function installShellMenus() {
  document.addEventListener("keydown", onKey);
  document.addEventListener("pointerdown", onPointer);
  document.addEventListener("click", onClick);
  return () => {
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("pointerdown", onPointer);
    document.removeEventListener("click", onClick);
  };
}

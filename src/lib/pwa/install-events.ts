export const INSTALL_TRIGGERS = [
  "registration",
  "calendar",
  "scanner",
  "menu",
  "install_page",
] as const;
export const INSTALL_VARIANTS = [
  "native_prompt",
  "ios_guide",
  "open_in_browser_guide",
  "desktop_hint",
] as const;

export type InstallTrigger = (typeof INSTALL_TRIGGERS)[number];
export type InstallVariant = (typeof INSTALL_VARIANTS)[number];

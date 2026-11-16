export type CtaMode = "register" | "external_link" | "contact" | "none";

/** The main button of an event page, as an administrator sets it. */
export type CtaSettings = {
  ctaMode: CtaMode;
  ctaUrl: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
};
export type CtaSettingsIssue = "url_required" | "contact_required";

function isHttps(value: string | null) {
  if (!value) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * What a button mode needs: "Visit the website" an https address, "Contact the
 * organizer" an email or a phone. Registering and "no button" need nothing else.
 */
export function ctaSettingsIssues(settings: CtaSettings): CtaSettingsIssue[] {
  switch (settings.ctaMode) {
    case "register":
    case "none":
      return [];
    case "external_link":
      return isHttps(settings.ctaUrl) ? [] : ["url_required"];
    case "contact":
      return settings.contactEmail || settings.contactPhone ? [] : ["contact_required"];
    default: {
      const unknown: never = settings.ctaMode;
      throw new Error(`Unknown button mode ${String(unknown)}`);
    }
  }
}

/** The values saved for a mode: what another mode used is cleared, never left behind. */
export function storedCtaSettings(settings: CtaSettings): CtaSettings {
  return {
    ctaMode: settings.ctaMode,
    ctaUrl: settings.ctaMode === "external_link" ? settings.ctaUrl : null,
    contactEmail: settings.ctaMode === "contact" ? settings.contactEmail : null,
    contactPhone: settings.ctaMode === "contact" ? settings.contactPhone : null,
  };
}

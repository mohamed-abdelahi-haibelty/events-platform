export type PublicContact = { kind: "phone" | "email" | "website"; href: string };

type ContactFields = {
  websiteUrl: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
};

function httpsUrl(value: string) {
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

/**
 * The contact buttons of an organizer's public page, in order: phone first (people here
 * call or message before they write an email), then email, then the website. Every
 * channel the organizer gave is offered; a website must be https.
 */
export function publicContacts(fields: ContactFields): PublicContact[] {
  const contacts: PublicContact[] = [];
  const phone = (fields.contactPhone ?? "").replace(/[^\d+]/g, "");
  if (/\d/.test(phone)) contacts.push({ kind: "phone", href: `tel:${phone}` });
  const email = fields.contactEmail?.trim();
  if (email) contacts.push({ kind: "email", href: `mailto:${email}` });
  const website = httpsUrl(fields.websiteUrl?.trim() ?? "");
  if (website) contacts.push({ kind: "website", href: website });
  return contacts;
}

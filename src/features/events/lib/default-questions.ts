import type { ProfileField } from "@/features/registrations/lib/questions";

/**
 * Profile fields a new event shares from the start, besides first and last name (always
 * shared): organizers reach their participants by phone. They can untick it.
 */
export const PROFILE_FIELDS_BY_DEFAULT: readonly ProfileField[] = ["phone"];

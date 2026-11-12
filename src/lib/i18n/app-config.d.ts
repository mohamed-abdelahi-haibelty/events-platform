import type messages from "../../messages/fr.json";
import type { formats } from "./formats";
import type { routing } from "./routing";

// Types every next-intl API: locales, message keys (and their ICU arguments, from the
// declaration generated next to fr.json by `next typegen`) and named formats.
declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
    Formats: typeof formats;
  }
}

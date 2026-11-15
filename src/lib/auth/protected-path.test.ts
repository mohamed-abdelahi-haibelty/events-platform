import { expect, test } from "vitest";
import { protectedPath } from "./protected-path";
test.each([
  "/fr/profil",
  "/fr/inscriptions",
  "/ar/registrations",
  "/en/profile",
  "/fr/admin",
  "/ar/scan/a",
  "/en/organizer/events/new",
  "/fr/bienvenue",
  "/fr/devenir-organisateur",
  "/en/become-organizer",
  "/fr/profil/organisateur",
])("recognizes protected path %s", (path) => expect(protectedPath(path)).not.toBeNull());
test.each(["/fr", "/fr/connexion", "/en/sign-in", "/ar/events", "/fr/administrator", "/api/auth"])(
  "leaves public path %s alone",
  (path) => expect(protectedPath(path)).toBeNull(),
);

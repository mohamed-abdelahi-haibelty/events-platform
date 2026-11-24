import { expect, test } from "vitest";
import { isRegistrationPath, protectedPath } from "./protected-path";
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
  "/fr/revendiquer",
  "/ar/claim",
])("recognizes protected path %s", (path) => expect(protectedPath(path)).not.toBeNull());
test.each(["/fr", "/fr/connexion", "/en/sign-in", "/ar/events", "/fr/administrator", "/api/auth"])(
  "leaves public path %s alone",
  (path) => expect(protectedPath(path)).toBeNull(),
);
test.each([
  "/fr/evenements/forum-etudiant/inscription",
  "/ar/events/forum-etudiant/register",
  "/en/events/forum-etudiant/register",
  "/fr/evenements/forum-etudiant/inscription?x=1",
])("protects the registration page %s", (path) => {
  expect(protectedPath(path.split("?")[0] ?? "")).not.toBeNull();
  expect(isRegistrationPath(path)).toBe(true);
});
test.each([
  "/fr/evenements/forum-etudiant",
  "/fr/evenements/inscription",
  "/fr/evenements/a/b/inscription",
  "/fr/events/forum/inscription",
  "/en/events/forum/register/extra",
  "/de/events/forum/register",
])("does not take %s for a registration page", (path) => {
  expect(isRegistrationPath(path)).toBe(false);
});

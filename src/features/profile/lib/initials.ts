/**
 * Up to two initials for an avatar: first and last name, else the first two words of
 * the display name. Empty when nothing is known, so the caller can show an icon.
 */
export function initialsOf(person: {
  firstName: string | null;
  lastName: string | null;
  name: string;
}): string {
  const words = [person.firstName, person.lastName].every((part) => part?.trim())
    ? [person.firstName ?? "", person.lastName ?? ""]
    : [person.firstName ?? "", ...person.name.split(/\s+/)].filter((word) => word.trim());
  return words
    .slice(0, 2)
    .map((word) => Array.from(word.trim())[0] ?? "")
    .join("")
    .toLocaleUpperCase();
}

import { UserIcon } from "lucide-react";

import { Link } from "@/lib/i18n/navigation";

/** The fields of the signed-in person that the button shows. */
export type AccountButtonPerson = { firstName: string; initials: string };

const CLASSES =
  "hidden min-h-11 items-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground transition-transform duration-180 ease-out-soft hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none active:scale-97 motion-reduce:transition-none lg:inline-flex [&_svg]:size-4.5 [&_svg]:shrink-0";

/**
 * The desktop top bar's account entry: "Se connecter" when signed out; when signed in,
 * the person's avatar and first name, opening "Mes inscriptions".
 */
export function AccountButtonView({
  person,
  labels,
}: {
  person: AccountButtonPerson | null;
  labels: { signIn: string; accountHint?: string };
}) {
  if (!person)
    return (
      <Link href="/sign-in" className={`${CLASSES} px-4.5`}>
        <UserIcon aria-hidden />
        {labels.signIn}
      </Link>
    );
  // Spoken after the visible name ("Sara (mon compte)"), so the name starts as shown.
  const hint = labels.accountHint && ` ${labels.accountHint}`;
  return (
    <Link href="/registrations" className={`${CLASSES} ps-1.5 pe-4.5`}>
      <span
        aria-hidden
        className="inline-flex size-8 items-center justify-center rounded-full bg-accent font-display text-xs font-extrabold text-accent-foreground"
      >
        {person.initials || <UserIcon />}
      </span>
      <span className="max-w-32 truncate">
        <bdi>{person.firstName}</bdi>
      </span>
      {hint ? <span className="sr-only">{hint}</span> : null}
    </Link>
  );
}

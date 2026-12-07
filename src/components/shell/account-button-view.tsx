import { UserIcon } from "lucide-react";

import { Link } from "@/lib/i18n/navigation";

import { AccountMenu, type AccountMenuLabels, type AccountMenuPerson } from "./account-menu";

/** The fields of the signed-in person that the button shows. */
export type AccountButtonPerson = AccountMenuPerson;

/**
 * The desktop top bar's account entry: "Se connecter" when signed out; when signed in,
 * the person's avatar and first name, opening the account menu (their events for an
 * approved organizer, registrations, settings, sign-out).
 */
export function AccountButtonView({
  person,
  labels,
}: {
  person: AccountButtonPerson | null;
  labels: { signIn: string; menu?: AccountMenuLabels };
}) {
  if (!person || !labels.menu)
    return (
      <Link
        href="/sign-in"
        className="hidden min-h-11 items-center gap-2 rounded-full bg-primary px-4.5 text-sm font-bold text-primary-foreground transition-transform duration-180 ease-out-soft hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none active:scale-97 motion-reduce:transition-none lg:inline-flex [&_svg]:size-4.5 [&_svg]:shrink-0"
      >
        <UserIcon aria-hidden />
        {labels.signIn}
      </Link>
    );
  return <AccountMenu person={person} labels={labels.menu} variant="bar" />;
}

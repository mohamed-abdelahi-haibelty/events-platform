import { HouseIcon, TicketIcon, UserIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { BottomBar } from "./bottom-bar";

/** The participant bar from the design: Accueil, Inscriptions, Profil. */
export async function ParticipantBottomBar() {
  const t = await getTranslations("navigation");

  return (
    <BottomBar
      label={t("mainLabel")}
      items={[
        { href: "/", label: t("home"), icon: <HouseIcon aria-hidden /> },
        { href: "/registrations", label: t("registrations"), icon: <TicketIcon aria-hidden /> },
        { href: "/profile", label: t("profile"), icon: <UserIcon aria-hidden /> },
      ]}
    />
  );
}

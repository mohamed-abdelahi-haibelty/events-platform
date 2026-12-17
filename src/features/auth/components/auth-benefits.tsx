import { CheckIcon, QrCodeIcon, ShieldCheckIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { cn } from "@/lib/utils";

/** What one account gives: on the brand panel (desktop) and under the form (phone). */
export async function AuthBenefits({
  size = "body",
  className,
}: {
  size?: "body" | "small";
  className?: string;
}) {
  const t = await getTranslations("auth");
  const benefits = [
    { label: t("benefitRegistration"), icon: CheckIcon, chip: "bg-accent" },
    { label: t("benefitCard"), icon: QrCodeIcon, chip: "bg-brand-sky" },
    { label: t("benefitPrivacy"), icon: ShieldCheckIcon, chip: "bg-brand-peach" },
  ];
  return (
    <ul
      className={cn(
        "flex flex-col",
        size === "body" ? "gap-4 text-body" : "gap-3 text-small",
        className,
      )}
    >
      {benefits.map(({ label, icon: Icon, chip }) => (
        <li key={label} className="flex items-center gap-3">
          <span className={cn("shrink-0 rounded-xs p-2 text-foreground", chip)}>
            <Icon aria-hidden className={size === "body" ? "size-5" : "size-4"} />
          </span>
          {label}
        </li>
      ))}
    </ul>
  );
}

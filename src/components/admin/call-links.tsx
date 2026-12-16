import { MailIcon, MessageCircleIcon, PhoneIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { CopyButton } from "@/components/admin/copy-button";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

export type Callee = {
  name: string;
  /** E.164, with the same number grouped for reading. */
  phone: { href: string; label: string } | null;
  email: string | null;
};

const FOCUS = "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none rounded-sm";

export const whatsappHref = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "")}`;

/** The number of a list row: call, WhatsApp and copy, or an email when there is none. */
export function CallCell({ callee }: { callee: Callee }) {
  const t = useTranslations("adminCall");
  if (!callee.phone)
    return (
      <span className="flex flex-col items-start">
        <span className="text-xs text-muted-foreground">{t("noPhone")}</span>
        {callee.email ? (
          <a
            href={`mailto:${callee.email}`}
            aria-label={t("writeName", { name: callee.name })}
            className={cn(
              "relative z-10 inline-flex min-h-8 items-center gap-1.5 font-semibold underline underline-offset-4",
              FOCUS,
            )}
          >
            <MailIcon aria-hidden className="size-4 shrink-0" />
            {t("write")}
          </a>
        ) : null}
      </span>
    );
  const { href, label } = callee.phone;
  return (
    <span className="relative z-10 flex w-fit items-center gap-1">
      <a
        href={`tel:${href}`}
        aria-label={t("callName", { name: callee.name, phone: label })}
        className={cn(
          "inline-flex min-h-8 items-center gap-1.5 font-semibold whitespace-nowrap tabular-nums underline underline-offset-4",
          FOCUS,
        )}
      >
        <PhoneIcon aria-hidden className="size-4 shrink-0" />
        <bdi dir="ltr">{label}</bdi>
      </a>
      <a
        href={whatsappHref(href)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t("whatsappName", { name: callee.name })}
        title={t("whatsapp")}
        className={cn("hidden size-8 shrink-0 place-items-center hover:bg-card xl:grid", FOCUS)}
      >
        <MessageCircleIcon aria-hidden className="size-4" />
      </a>
      <span className="hidden xl:block">
        <CopyButton value={href} label={t("copy")} copiedLabel={t("copied")} small />
      </span>
    </span>
  );
}

/** The 44px call button of a phone row or a card; an email when there is no number. */
export function CallButton({ callee }: { callee: Callee }) {
  const t = useTranslations("adminCall");
  const href = callee.phone
    ? `tel:${callee.phone.href}`
    : callee.email
      ? `mailto:${callee.email}`
      : null;
  if (!href) return null;
  const Icon = callee.phone ? PhoneIcon : MailIcon;
  return (
    <a
      href={href}
      aria-label={
        callee.phone
          ? t("callName", { name: callee.name, phone: callee.phone.label })
          : t("writeName", { name: callee.name })
      }
      className={cn(buttonVariants({ variant: "icon" }), "relative z-10 bg-brand-lime")}
    >
      <Icon aria-hidden />
    </a>
  );
}

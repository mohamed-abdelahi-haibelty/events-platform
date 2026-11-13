import { headers } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { requireAdmin, requireUser } from "@/lib/authz";
import { redirect } from "@/lib/i18n/navigation";
import { EmptyState } from "@/components/empty-state";

/** Every data query/action must also use a guard; layouts alone are not a boundary. */
export async function AreaGuard({
  children,
  admin = false,
}: {
  children: ReactNode;
  admin?: boolean;
}) {
  const result = await (admin ? requireAdmin() : requireUser());
  if (result.ok) return children;
  const locale = await getLocale();
  if (result.code === "UNAUTHENTICATED") {
    const next = (await headers()).get("x-auth-return-path") ?? "";
    redirect({ locale, href: { pathname: "/sign-in", query: { next } } });
  }
  const t = await getTranslations("errors");
  return (
    <>
      <h1 className="sr-only">{t(result.code)}</h1>
      <EmptyState message={t(result.code)} />
    </>
  );
}

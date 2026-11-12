import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { PageHeader } from "@/components/page-header";
import { MainContent } from "@/components/shell/main-content";
import { serverEnv } from "@/lib/env";

import { DemoForm } from "./_components/demo-form";
import { DEMO_CRASH_EMAIL, DEMO_FULL_EMAIL } from "./schema";

export const metadata: Metadata = {
  title: "Form",
  robots: { index: false, follow: false },
};

/**
 * Reference for forms built on a safe action: client validation, server validation,
 * an expected failure (`full@example.com`) and an unexpected one (`crash@example.com`).
 * Not available in production.
 */
export default function DemoFormPage() {
  if (serverEnv.APP_ENV === "production") notFound();

  return (
    <MainContent className="max-w-lg gap-4 py-6">
      <PageHeader title="Formulaire" />
      <p className="text-small text-muted-foreground">
        {DEMO_FULL_EMAIL} → complet · {DEMO_CRASH_EMAIL} → erreur inattendue
      </p>
      <FormMessagesProvider>
        <DemoForm />
      </FormMessagesProvider>
    </MainContent>
  );
}

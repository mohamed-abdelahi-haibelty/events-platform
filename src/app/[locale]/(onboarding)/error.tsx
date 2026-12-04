"use client";
import { ErrorView } from "@/components/shell/error-view";
export default function OnboardingError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorView error={error} retry={retry} />;
}

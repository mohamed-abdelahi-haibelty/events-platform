"use client";

import { CheckIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/lib/i18n/navigation";

import { organizerOptionDecisionAction } from "../actions";
import { organizerOptionDecisionSchema } from "../schemas";

type Decision = "accept" | "decline" | "cancel";

/** The organizer's buttons on a request: accept or decline the quote, or withdraw it. */
export function OptionDecisionButtons({
  eventId,
  requestId,
  choices,
  pending,
}: {
  eventId: string;
  requestId: string;
  choices: readonly { decision: Decision; label: string }[];
  pending: string;
}) {
  const router = useRouter();
  const decision = useRef<Decision>("accept");
  const [chosen, setChosen] = useState<Decision | null>(null);
  const form = useActionForm({
    schema: organizerOptionDecisionSchema,
    action: organizerOptionDecisionAction,
    readValues: () => ({ eventId, requestId, decision: decision.current }),
    onSuccess: () => router.refresh(),
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-2">
      <FormAlert message={form.formError} />
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => (
          <Button
            key={choice.decision}
            {...form.submitProps}
            size="md"
            variant={choice.decision === "accept" ? "default" : "ghost"}
            className={choice.decision === "accept" ? "flex-1" : "flex-1 bg-card"}
            onClick={() => {
              decision.current = choice.decision;
              setChosen(choice.decision);
            }}
          >
            {choice.decision === "accept" ? <CheckIcon aria-hidden /> : <XIcon aria-hidden />}
            {form.pending && chosen === choice.decision ? pending : choice.label}
          </Button>
        ))}
      </div>
    </form>
  );
}

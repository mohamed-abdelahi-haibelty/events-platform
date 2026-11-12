"use client";

import { useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { notify } from "@/components/notify";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldGroup, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import { submitDemoAction } from "../actions";
import { demoSchema } from "../schema";

export function DemoForm() {
  const [done, setDone] = useState<string>();
  const form = useActionForm({
    schema: demoSchema,
    action: submitDemoAction,
    onSuccess: ({ greeting }) => {
      setDone(greeting);
      notify.success(`Merci ${greeting} !`);
    },
  });

  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <Card>
        <FieldGroup>
          <Field>
            <FieldLabel {...form.labelProps("name")}>Nom</FieldLabel>
            <Input autoComplete="name" {...form.controlProps("name")} />
            <FieldError {...form.errorProps("name")}>{form.fieldError("name")}</FieldError>
          </Field>
          <Field>
            <FieldLabel {...form.labelProps("email")}>E-mail</FieldLabel>
            <Input type="email" autoComplete="email" {...form.controlProps("email")} />
            <FieldError {...form.errorProps("email")}>{form.fieldError("email")}</FieldError>
          </Field>
          <Field orientation="horizontal">
            <Checkbox {...form.controlProps("consent")} />
            <FieldTitle {...form.labelProps("consent")}>
              J&apos;accepte la politique de confidentialité
            </FieldTitle>
          </Field>
          <FieldError {...form.errorProps("consent")}>{form.fieldError("consent")}</FieldError>
        </FieldGroup>
      </Card>
      <FormAlert message={form.formError} />
      {done ? <p role="status">Envoyé pour {done}.</p> : null}
      <Button width="full" {...form.submitProps}>
        Envoyer
      </Button>
    </form>
  );
}

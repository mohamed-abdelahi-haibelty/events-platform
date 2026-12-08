"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { FormField } from "@/components/forms/form-field";
import { Input } from "@/components/ui/input";
import { EVENT_AUTHORING } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

import { registrationStepSchema } from "../../schemas";
import { DateTimeField, SwitchField } from "./editor-fields";
import { StepForm } from "./step-form";

/**
 * O5 (step 3): free or paid entry, capacity (optional and off by default for free
 * entry, mandatory for paid entry), and when registration opens and closes (closing
 * defaults to the start).
 */
export function RegistrationSection({
  eventId,
  action,
  initial,
}: {
  eventId: string;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  initial: {
    opensDate: string;
    opensTime: string;
    closesDate: string;
    closesTime: string;
    entryType: "free" | "paid";
    priceText: string;
    capacity: string;
    showRegisteredCount: boolean;
  };
}) {
  const t = useTranslations("eventEditor.registration");
  const [entry, setEntry] = useState(initial.entryType);
  const [limited, setLimited] = useState(initial.capacity !== "");
  const [showCount, setShowCount] = useState(initial.showRegisteredCount);
  const capacityOn = entry === "paid" || limited;
  return (
    <StepForm
      step="registration"
      eventId={eventId}
      schema={registrationStepSchema}
      action={action}
      title={t("sectionTitle")}
    >
      {(form) => (
        <>
          <fieldset>
            <legend className="mb-1.5 text-small font-semibold">{t("entry")}</legend>
            <div className="flex gap-2">
              {(["free", "paid"] as const).map((value) => (
                <label
                  key={value}
                  className={cn(
                    "inline-flex h-11 cursor-pointer items-center rounded-full px-4 text-small font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                    entry === value ? "bg-primary text-primary-foreground" : "bg-muted",
                  )}
                >
                  <input
                    type="radio"
                    name="entryType"
                    value={value}
                    checked={entry === value}
                    onChange={() => setEntry(value)}
                    className="sr-only"
                  />
                  {value === "free" ? t("free") : t("paid")}
                </label>
              ))}
            </div>
          </fieldset>
          {entry === "paid" ? (
            <FormField form={form} name="priceText" label={t("price")} hint={t("priceHint")}>
              <Input
                {...form.controlProps("priceText")}
                defaultValue={initial.priceText}
                placeholder={t("priceExample")}
                maxLength={EVENT_AUTHORING.priceTextMaxLength}
              />
            </FormField>
          ) : null}

          <SwitchField
            name="limitCapacity"
            label={t("limit")}
            hint={entry === "paid" ? t("limitPaid") : t("limitFree")}
            checked={capacityOn}
            disabled={entry === "paid"}
            onCheckedChange={(value) => {
              setLimited(value);
              form.changed();
            }}
          />
          {capacityOn ? (
            <FormField form={form} name="capacity" label={t("capacity")}>
              <Input
                {...form.controlProps("capacity")}
                type="number"
                inputMode="numeric"
                min={1}
                max={EVENT_AUTHORING.maxCapacity}
                dir="ltr"
                placeholder={t("capacityExample")}
                defaultValue={initial.capacity}
              />
            </FormField>
          ) : (
            <p
              {...form.errorProps("capacity")}
              className="text-small text-destructive empty:hidden"
            >
              {form.fieldError("capacity")}
            </p>
          )}
          <SwitchField
            name="showRegisteredCount"
            label={t("showCount")}
            hint={t("showCountHint")}
            checked={showCount}
            onCheckedChange={(value) => {
              setShowCount(value);
              form.changed();
            }}
          />
          <h3 className="text-small font-bold">{t("period")}</h3>
          <p className="-mt-3 text-small text-muted-foreground">{t("periodHint")}</p>
          <div className="grid gap-4 lg:grid-cols-2">
            <DateTimeField
              form={form}
              dateName="opensDate"
              timeName="opensTime"
              label={t("opens")}
              hint={t("opensHint")}
              date={initial.opensDate}
              time={initial.opensTime}
              optionalTime
            />
            <DateTimeField
              form={form}
              dateName="closesDate"
              timeName="closesTime"
              label={t("closes")}
              hint={t("closesHint")}
              date={initial.closesDate}
              time={initial.closesTime}
              optionalTime
            />
          </div>
        </>
      )}
    </StepForm>
  );
}

"use client";

import { BellOffIcon, BellRingIcon, MonitorSmartphoneIcon, ShieldOffIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useState, useTransition } from "react";

import { FormSelect } from "@/components/form-select";
import { notify } from "@/components/notify";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useRouter } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";
import type { PushSupport } from "@/lib/push/prompt";

import {
  removePushDeviceAction,
  savePushPreferencesAction,
  unsubscribePushAction,
} from "../actions";
import type { PushPreferences } from "../schemas";
import { PushOffer, type PushOfferContext } from "./push-offer";

export type SettingsDevice = {
  id: string;
  endpoint: string;
  label: string;
  /** "Chrome · Android · depuis le 12 nov." */
  since: string;
  /** "… · vu le 10 nov." or "… · ajouté le 12 nov." */
  seen: string;
};

type DeviceState =
  | { kind: "loading" }
  | { kind: "on"; endpoint: string }
  | { kind: "off" }
  | { kind: "blocked" }
  | { kind: "ios" }
  | { kind: "unsupported" };

const HOURS = Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, "0")}:00`);

/**
 * Account → Notifications: this device (on, off, blocked by the browser), one switch per
 * group, quiet hours and the list of devices. Email stays on whatever is chosen here.
 */
export function NotificationSettings({
  context,
  preferences,
  devices,
}: {
  context: PushOfferContext;
  preferences: PushPreferences;
  devices: readonly SettingsDevice[];
}) {
  const t = useTranslations("notifications.settings");
  const tNotifications = useTranslations("notifications");
  const switchLabels = {
    eventDay: [t("eventDay"), t("eventDayHint")],
    eventUpdates: [t("eventUpdates"), t("eventUpdatesHint")],
    cardUpdated: [t("cardUpdated"), t("cardUpdatedHint")],
    forYou: [t("forYou"), t("forYouHint")],
    orgAccountEvents: [t("orgAccountEvents"), t("orgAccountEventsHint")],
    orgCapacity: [t("orgCapacity"), t("orgCapacityHint")],
    orgDailyRegistrations: [t("orgDailyRegistrations"), t("orgDailyRegistrationsHint")],
    orgActions: [t("orgActions"), t("orgActionsHint")],
    eventDayScanner: [t("eventDayScanner"), t("eventDayScannerHint")],
    scanInvite: [t("scanInvite"), t("scanInviteHint")],
    adminQueue: [t("adminQueue"), t("adminQueueHint")],
  } as const;
  const switches = Object.keys(switchLabels) as (keyof typeof switchLabels)[];
  const hasOperations =
    preferences.orgAccountEvents !== undefined ||
    preferences.eventDayScanner !== undefined ||
    preferences.adminQueue !== undefined;
  const quietLabels = { quietStart: t("quietStart"), quietEnd: t("quietEnd") };
  const locale = useLocale();
  const router = useRouter();
  const id = useId();
  const [device, setDevice] = useState<DeviceState>({ kind: "loading" });
  const [values, setValues] = useState(preferences);
  const [requested, setRequested] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [saving, startSaving] = useTransition();
  const [changing, startChange] = useTransition();

  useEffect(() => {
    let active = true;
    void import("@/lib/pwa/push-client").then(async (client) => {
      const support: PushSupport = await client.pushReadiness();
      const subscription = support === "supported" ? await client.currentPushSubscription() : null;
      const next: DeviceState =
        support === "ios-install"
          ? { kind: "ios" }
          : support === "unsupported"
            ? { kind: "unsupported" }
            : client.pushPermission() === "denied"
              ? { kind: "blocked" }
              : subscription && devices.some((entry) => entry.endpoint === subscription.endpoint)
                ? { kind: "on", endpoint: subscription.endpoint }
                : { kind: "off" };
      if (active) setDevice(next);
    });
    return () => {
      active = false;
    };
  }, [devices, refresh]);

  function turnOff(endpoint: string) {
    startChange(async () => {
      const { currentPushSubscription } = await import("@/lib/pwa/push-client");
      await (await currentPushSubscription())?.unsubscribe().catch(() => false);
      const result = await unsubscribePushAction({ endpoint }, locale);
      if (!result.ok) notify.actionError(result.error);
      router.refresh();
      setRefresh((value) => value + 1);
    });
  }

  function remove(entry: SettingsDevice) {
    startChange(async () => {
      if (device.kind === "on" && device.endpoint === entry.endpoint) {
        const { currentPushSubscription } = await import("@/lib/pwa/push-client");
        await (await currentPushSubscription())?.unsubscribe().catch(() => false);
      }
      const result = await removePushDeviceAction({ deviceId: entry.id }, locale);
      if (!result.ok) {
        notify.actionError(result.error);
        return;
      }
      notify.success(t("removed"));
      router.refresh();
      setRefresh((value) => value + 1);
    });
  }

  function save() {
    startSaving(async () => {
      const result = await savePushPreferencesAction(values, locale);
      if (!result.ok) {
        notify.actionError(result.error);
        return;
      }
      notify.success(t("saved"));
    });
  }

  const current =
    device.kind === "on" ? devices.find((entry) => entry.endpoint === device.endpoint) : undefined;
  const tile = "flex flex-col gap-3 rounded-md bg-card p-4 lg:rounded-lg lg:p-5";
  // From `lg`, the two columns of the design: this device and the switches, then quiet
  // hours and the devices; this device's tile takes the tone of its state.
  const column = "contents lg:flex lg:flex-col lg:gap-4";

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start">
      <div className={column}>
        <section
          className={cn(
            tile,
            device.kind === "on" && "lg:bg-primary lg:text-primary-foreground",
            device.kind === "blocked" && "lg:bg-brand-peach",
          )}
          data-testid="device-status"
          aria-live="polite"
        >
          {!context.publicKey ? (
            <p className="text-small">{t("unavailable")}</p>
          ) : device.kind === "on" ? (
            <div className="flex items-center gap-3">
              <BellRingIcon
                aria-hidden
                className="size-6 shrink-0 text-success lg:text-brand-lime"
              />
              <div className="min-w-0 flex-1">
                <p className="text-small font-bold">{t("deviceOn")}</p>
                {current ? (
                  <p className="text-small text-muted-foreground lg:text-on-primary-muted">
                    {current.since}
                  </p>
                ) : null}
              </div>
              <Button
                variant="secondary"
                className="bg-muted"
                disabled={changing}
                onClick={() => turnOff(device.endpoint)}
              >
                {t("disable")}
              </Button>
            </div>
          ) : device.kind === "off" || device.kind === "ios" ? (
            <div className="flex flex-wrap items-center gap-3">
              <BellOffIcon aria-hidden className="size-6 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-small font-bold">{t("deviceOff")}</p>
                <p className="text-small text-muted-foreground">{t("deviceOffHint")}</p>
              </div>
              <Button size="md" onClick={() => setRequested((value) => value + 1)}>
                {tNotifications("enable")}
              </Button>
            </div>
          ) : device.kind === "blocked" ? (
            <div className="flex gap-3" data-testid="push-blocked">
              <ShieldOffIcon aria-hidden className="size-6 shrink-0 text-warning" />
              <div>
                <p className="text-small font-bold">{t("blockedTitle")}</p>
                <p className="text-small text-muted-foreground lg:text-foreground">
                  {t("blockedText")}
                </p>
              </div>
            </div>
          ) : device.kind === "unsupported" ? (
            <p className="text-small">{t("unsupported")}</p>
          ) : null}
          <PushOffer
            source="settings"
            trigger="request"
            context={context}
            requested={requested}
            onSubscribed={() => {
              router.refresh();
              setRefresh((value) => value + 1);
            }}
          />
        </section>

        <section className={tile} aria-labelledby={`${id}-registrations`}>
          <h2 id={`${id}-registrations`} className="font-display text-h3 font-extrabold">
            {hasOperations ? t("operationsCategories") : t("registrations")}
          </h2>
          <ul className="flex flex-col divide-y divide-border">
            {switches
              .filter((key) => values[key] !== undefined)
              .map((key) => (
                <li key={key} className="flex min-h-14 items-center justify-between gap-4 py-2">
                  <label htmlFor={`${id}-${key}`} className="min-w-0 flex-1">
                    <span className="block text-small font-bold">{switchLabels[key][0]}</span>
                    <span className="block text-small text-muted-foreground">
                      {switchLabels[key][1]}
                    </span>
                  </label>
                  <Switch
                    id={`${id}-${key}`}
                    checked={values[key] ?? false}
                    onCheckedChange={(checked) =>
                      setValues((previous) => ({ ...previous, [key]: checked }))
                    }
                  />
                </li>
              ))}
          </ul>
        </section>
      </div>

      <div className={column}>
        <section className={tile} aria-labelledby={`${id}-quiet`}>
          <h2 id={`${id}-quiet`} className="font-display text-h3 font-extrabold">
            {t("quietHours")}
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {(["quietStart", "quietEnd"] as const).map((key) => (
              <div key={key}>
                <label htmlFor={`${id}-${key}`} className="mb-2 block text-small font-semibold">
                  {quietLabels[key]}
                </label>
                <FormSelect
                  control={{ name: key, id: `${id}-${key}` }}
                  options={HOURS.map((hour) => ({ value: hour, label: hour }))}
                  defaultValue={HOURS.includes(values[key]) ? values[key] : null}
                  required
                  onValueChange={(value) =>
                    value ? setValues((previous) => ({ ...previous, [key]: value })) : undefined
                  }
                />
              </div>
            ))}
          </div>
          <p className="text-small text-muted-foreground">{t("quietHint")}</p>
          <Button disabled={saving} onClick={save}>
            {saving ? t("saving") : t("save")}
          </Button>
        </section>

        <section className={tile} aria-labelledby={`${id}-devices`}>
          <h2 id={`${id}-devices`} className="font-display text-h3 font-extrabold">
            {t("devices")}
          </h2>
          {devices.length === 0 ? (
            <p className="text-small text-muted-foreground">{t("noDevices")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border" data-testid="device-list">
              {devices.map((entry) => (
                <li key={entry.id} className="flex items-center gap-3 py-2">
                  <MonitorSmartphoneIcon aria-hidden className="size-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-small font-bold">
                      {device.kind === "on" && device.endpoint === entry.endpoint
                        ? t("thisDevice")
                        : t("otherDevice")}
                    </p>
                    <p className="text-small text-muted-foreground">{entry.seen}</p>
                  </div>
                  <Button
                    variant="ghost"
                    disabled={changing}
                    aria-label={t("removeLabel", { label: entry.label })}
                    onClick={() => remove(entry)}
                  >
                    {t("remove")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <p className="text-small text-muted-foreground lg:col-span-2">{t("emailNote")}</p>
    </div>
  );
}

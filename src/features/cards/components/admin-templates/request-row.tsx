import {
  CircleCheckIcon,
  ExternalLinkIcon,
  ImageIcon,
  PaletteIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { CopyButton } from "@/components/admin/copy-button";
import type { getWaitLabels } from "@/components/admin/wait-labels";
import { CloudImage } from "@/components/media/cloud-image";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { deliveryUrl } from "@/lib/cloudinary/url";
import type { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import type { ArtworkRequest } from "../../artwork-queries";
import type { CardView } from "../../queries";
import { CardThumb } from "../card-thumb";
import { CreateTemplateFromArtwork } from "../create-template-from-artwork";

const SOON_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;
const LINK = "font-semibold underline-offset-4 hover:underline";

/**
 * One request: what was sent (the rendered card, or the brief's logo and colours), who
 * and for which event, how long it has waited and how soon the event is, and the one
 * next step with what it does.
 */
export async function RequestRow({
  request,
  sample,
  wait,
  format,
  now,
}: {
  request: ArtworkRequest;
  sample: CardView;
  wait: Awaited<ReturnType<typeof getWaitLabels>>;
  format: ReturnType<typeof getAppFormatter>;
  now: Date;
}) {
  const t = await getTranslations("cardArtwork");
  const soon = request.startsAt.getTime() - now.getTime() < SOON_DAYS * DAY && request.endsAt > now;
  const config = request.config;
  const warnings = request.check?.warnings ?? [];
  const event = request.optionRequestId ? (
    <Link
      href={{ pathname: "/admin/options/[id]", params: { id: request.optionRequestId } }}
      className={LINK}
      aria-label={t("admin.openOption", { event: request.eventTitle })}
    >
      <bdi>{request.eventTitle}</bdi>
    </Link>
  ) : (
    <bdi className="font-semibold">{request.eventTitle}</bdi>
  );
  return (
    <li
      id={`request-${request.id}`}
      data-kind={request.kind}
      className="grid scroll-mt-4 gap-3 rounded-lg bg-card p-3 sm:grid-cols-[7rem_minmax(0,1fr)] lg:grid-cols-[7rem_minmax(0,1fr)_minmax(14rem,auto)] lg:items-start"
    >
      <div className="flex flex-col items-start gap-1.5">
        {request.kind === "artwork" && config && request.artworkPublicId ? (
          <>
            <CardThumb
              card={{
                ...sample,
                organizer: { name: request.organizerName, logoPublicId: request.organizerLogo },
                template: config,
              }}
              width={112}
            />
            <a
              href={deliveryUrl("card_art_print", request.artworkPublicId)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold underline underline-offset-4"
            >
              {t("admin.openFile")}
              <ExternalLinkIcon aria-hidden className="size-3.5" />
            </a>
          </>
        ) : request.brief?.logoPublicId ? (
          <>
            <div className="w-28 overflow-hidden rounded-md bg-muted p-2">
              <CloudImage
                family="logo"
                publicId={request.brief.logoPublicId}
                alt={t("admin.logo")}
                sizes="112px"
              />
            </div>
            <a
              href={deliveryUrl("logo_card", request.brief.logoPublicId)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold underline underline-offset-4"
            >
              {t("admin.openLogo")}
              <ExternalLinkIcon aria-hidden className="size-3.5" />
            </a>
          </>
        ) : (
          <div className="grid aspect-square w-28 place-items-center rounded-md border-2 border-dashed border-border p-2 text-center text-xs font-semibold text-muted-foreground">
            {t("admin.noLogo")}
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-body font-bold break-words">
          {event}
          {" · "}
          <Link
            href={{ pathname: "/admin/organizers/[id]", params: { id: request.organizerId } }}
            className={LINK}
            aria-label={t("admin.openOrganizer", { name: request.organizerName })}
          >
            <bdi>{request.organizerName}</bdi>
          </Link>
        </p>
        <div className="flex flex-wrap items-center gap-2 text-small">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            {request.kind === "artwork" ? (
              <ImageIcon aria-hidden className="size-4" />
            ) : (
              <PaletteIcon aria-hidden className="size-4" />
            )}
            {request.kind === "artwork" ? t("admin.artwork") : t("admin.brief")}
          </span>
          <StatusBadge
            status={request.status === "submitted" ? "pending" : "in_progress"}
            label={request.status === "submitted" ? t("admin.submitted") : t("admin.inProgress")}
          />
        </div>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-muted-foreground">
          <span>{wait.waiting(request.createdAt, now)}</span>
          <span className={cn(soon && "font-semibold text-foreground")}>
            {t("admin.event", {
              when: wait.event({ ...request, status: request.eventStatus }, now),
            })}
          </span>
          {soon ? <Badge variant="warning">{t("admin.eventSoon")}</Badge> : null}
        </p>

        {request.kind === "artwork" && config ? (
          <>
            <p className="flex flex-wrap gap-x-2 text-small">
              <bdi dir="ltr">
                {t("file.dimensions", {
                  width: String(request.width),
                  height: String(request.height),
                })}
              </bdi>
              <span aria-hidden>·</span>
              <span>
                {config.orientation === "portrait"
                  ? t("template.portrait")
                  : t("template.landscape")}
              </span>
              <span aria-hidden>·</span>
              <bdi dir="ltr">{(request.format ?? "").toUpperCase()}</bdi>
              <span aria-hidden>·</span>
              <bdi dir="ltr">
                {t("file.megabytes", {
                  size: format.number((request.bytes ?? 0) / 1048576, {
                    maximumFractionDigits: 1,
                  }),
                })}
              </bdi>
            </p>
            {warnings.length > 0 ? (
              <div className="flex gap-2 rounded-md bg-warning/15 p-2.5 text-small">
                <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
                <div className="flex flex-col gap-1">
                  {warnings.map((warning) => (
                    <p key={warning} className="font-semibold">
                      {warning === "no_bleed" ? t("file.noBleed") : warning}
                    </p>
                  ))}
                  <p>{t("admin.noBleedNext")}</p>
                </div>
              </div>
            ) : (
              <p className="flex items-center gap-1.5 text-small text-muted-foreground">
                <CircleCheckIcon aria-hidden className="size-4 text-success" />
                {t("admin.checksPassed")}
              </p>
            )}
            <p className="text-small text-muted-foreground">
              {[
                t("admin.plate", {
                  style: {
                    white: t("plate.white"),
                    ink: t("plate.ink"),
                    accent: t("plate.accent"),
                  }[config.plate.style],
                }),
                config.fields.dateTime ? t("admin.dateShown") : t("admin.dateHidden"),
                config.fields.freeLine
                  ? t("admin.freeLine", { text: config.fields.freeLine })
                  : null,
                t("admin.qr", { size: String(config.qrSizeMm) }),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </>
        ) : null}

        {request.brief ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-small font-semibold">{t("admin.colors")}</span>
              {request.brief.colors.map((color) => {
                const code = `#${color.toUpperCase()}`;
                return (
                  <span
                    key={color}
                    className="inline-flex items-center gap-1.5 rounded-full bg-muted py-1 ps-1 pe-1"
                  >
                    <span
                      aria-hidden
                      className="size-6 rounded-full shadow-[inset_0_0_0_1px_var(--border)]"
                      style={{ background: code }}
                    />
                    <bdi dir="ltr" className="font-mono text-small select-all">
                      {code}
                    </bdi>
                    <CopyButton
                      value={code}
                      label={t("admin.copyColor", { code })}
                      copiedLabel={t("admin.copied")}
                      small
                    />
                  </span>
                );
              })}
            </div>
            <p className="text-small">
              <span className="font-semibold">{t("admin.note")} · </span>
              {request.brief.note ? (
                <span dir="auto" className="wrap-anywhere">
                  {request.brief.note}
                </span>
              ) : (
                <span className="text-muted-foreground">{t("admin.noNote")}</span>
              )}
            </p>
            {request.brief.logoPublicId ? null : (
              <p className="text-small text-muted-foreground">{t("admin.noLogo")}</p>
            )}
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-1 lg:items-end lg:text-end">
        <p className="text-xs font-semibold text-muted-foreground">
          {request.status === "submitted" ? t("admin.stageRequest") : t("admin.stageDraft")}
        </p>
        {request.templateId ? (
          <Link
            href={{ pathname: "/admin/templates", query: { edit: request.templateId } }}
            className={buttonVariants({ variant: "secondary", className: "w-fit bg-muted" })}
          >
            {t("admin.openTemplate")}
          </Link>
        ) : request.kind === "artwork" ? (
          <>
            <CreateTemplateFromArtwork submissionId={request.id} />
            <p className="max-w-72 text-xs text-muted-foreground">{t("admin.createHint")}</p>
          </>
        ) : (
          <>
            <Link
              href={{ pathname: "/admin/templates", query: { create: "1", request: request.id } }}
              className={buttonVariants({
                size: "md",
                className: "h-auto min-h-11 w-fit max-w-full py-2 whitespace-normal",
              })}
            >
              {t("admin.createFromBrief")}
            </Link>
            <p className="max-w-72 text-xs text-muted-foreground">
              {t("admin.createFromBriefHint")}
            </p>
          </>
        )}
      </div>
    </li>
  );
}

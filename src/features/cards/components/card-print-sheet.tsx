import { FileIcon, IdCardIcon, QrCodeIcon, ScissorsIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type * as React from "react";

import { Logo } from "@/components/logo";
import { APP_NAME } from "@/lib/config";

import { PrintedOn } from "./printed-on";
import "./card-print-sheet.css";

const MARKS = ["ts", "te", "bs", "be"] as const;

/**
 * The printed page (`card-03-impression-a4`): A4 without margins, the card at exactly
 * 105 × 148 mm with crop marks 3 mm outside its corners, four tips and a footer with
 * the reference and the print date. On screen only the card shows.
 */
export async function CardPrintSheet({
  title,
  summary,
  reference,
  landscape = false,
  children,
}: {
  title: string;
  /** "Sara Al Harbi · Ven. 20 nov. 2026, 21:00 · Mukhraj 8, Riyad" */
  summary: string;
  reference: string;
  landscape?: boolean;
  children: React.ReactNode;
}) {
  const t = await getTranslations("cardPage.printSheet");
  const tips = [
    { key: "cut", Icon: ScissorsIcon, title: t("tips.cut.title"), text: t("tips.cut.text") },
    { key: "paper", Icon: FileIcon, title: t("tips.paper.title"), text: t("tips.paper.text") },
    { key: "holder", Icon: IdCardIcon, title: t("tips.holder.title"), text: t("tips.holder.text") },
    { key: "qr", Icon: QrCodeIcon, title: t("tips.qr.title"), text: t("tips.qr.text") },
  ];
  return (
    <div className="cp-sheet">
      <div className="cp-only cp-head">
        <span className="cp-brand">
          <span className="cp-brand-mark" aria-hidden>
            <Logo size={40} label={APP_NAME} />
          </span>
          {APP_NAME}
        </span>
        <span className="cp-scale">{t("scale")}</span>
      </div>
      <div className="cp-only cp-title">
        <p className="cp-heading">{t("heading", { title })}</p>
        <p className="cp-summary">{summary}</p>
      </div>
      <div
        className="cp-marks"
        data-landscape={landscape ? "" : undefined}
        data-testid="card-print-area"
      >
        {children}
        {MARKS.map((corner) => (
          <span key={corner} className={`cp-mark cp-mark-${corner}`} aria-hidden />
        ))}
        <span className="cp-only cp-size" aria-hidden>
          <span>
            <ScissorsIcon />
            <span dir="ltr">{landscape ? t("landscapeSize") : t("size")}</span>
          </span>
        </span>
      </div>
      <ul className="cp-only cp-tips">
        {tips.map(({ key, Icon, title, text }) => (
          <li key={key}>
            <Icon aria-hidden />
            <span>
              <strong>{title}</strong>
              <span>{text}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="cp-only cp-foot">
        <span>{t("personal")}</span>
        <PrintedOn reference={reference} />
      </div>
    </div>
  );
}

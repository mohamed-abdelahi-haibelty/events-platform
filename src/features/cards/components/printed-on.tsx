"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

/** "Réf. 3E4F-5A6B · imprimée le 18/11/2026" in the printed sheet's footer. */
export function PrintedOn({ reference }: { reference: string }) {
  const t = useTranslations("cardPage.printSheet");
  const format = useFormatter();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const update = () => setNow(new Date());
    window.addEventListener("beforeprint", update);
    return () => window.removeEventListener("beforeprint", update);
  }, []);

  return (
    // The server's day can differ from the device's; the device's date is the one printed.
    <span suppressHydrationWarning>
      {t.rich("footerRef", {
        reference,
        ltr: (chunks) => <bdi dir="ltr">{chunks}</bdi>,
        date: format.dateTime(now, {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          numberingSystem: "latn",
        }),
      })}
    </span>
  );
}

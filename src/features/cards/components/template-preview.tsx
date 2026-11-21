import type { CardView } from "../queries";
import { RegistrationCard } from "./registration-card";

export function TemplatePreview({
  card,
  withQr,
  withoutQr,
}: {
  card: CardView;
  withQr: string;
  withoutQr: string;
}) {
  return (
    <div className="grid gap-4 xl:grid-cols-2" data-testid="template-preview">
      <figure className="flex min-w-0 flex-col gap-2">
        <figcaption className="text-small font-bold">{withQr}</figcaption>
        <RegistrationCard card={{ ...card, state: "valid", qrToken: "v1.sample.preview" }} />
      </figure>
      <figure className="flex min-w-0 flex-col gap-2">
        <figcaption className="text-small font-bold">{withoutQr}</figcaption>
        <RegistrationCard card={{ ...card, state: "no_qr", qrToken: null }} />
      </figure>
    </div>
  );
}

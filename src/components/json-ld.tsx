import { serializeJsonLd } from "@/lib/seo/structured-data";

/** Only serialized structured data crosses this HTML boundary. */
export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}

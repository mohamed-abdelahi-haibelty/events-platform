"use client";

import { useState } from "react";

import { ImageUploader } from "@/components/media/image-uploader";
import { Card } from "@/components/ui/card";
import type { ImageKind } from "@/lib/cloudinary/media";

import { verifyDemoUploadAction } from "../actions";

function DemoField({ kind, label, locale }: { kind: ImageKind; label: string; locale: string }) {
  const [value, setValue] = useState<string | null>(null);
  const [check, setCheck] = useState<string>("—");
  return (
    <Card className="flex flex-col gap-3 p-4">
      <ImageUploader
        kind={kind}
        label={label}
        value={value}
        onChange={async (publicId) => {
          setValue(publicId);
          if (!publicId) return setCheck("—");
          setCheck("…");
          const result = await verifyDemoUploadAction({ kind, publicId }, locale);
          setCheck(result.ok ? `verified ${result.data.publicId}` : `refused ${result.error.code}`);
        }}
      />
      <output data-testid={`${kind}-check`} className="text-small text-muted-foreground">
        {check}
      </output>
    </Card>
  );
}

export function MediaDemo({ locale }: { locale: string }) {
  return (
    <div className="flex flex-col gap-4">
      <DemoField kind="event_cover" label="Cover" locale={locale} />
      <DemoField kind="organizer_logo" label="Logo" locale={locale} />
    </div>
  );
}

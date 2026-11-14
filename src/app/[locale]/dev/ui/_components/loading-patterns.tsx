"use client";

import { CheckIcon, TicketIcon } from "lucide-react";
import { useState } from "react";

import { SectionHeading } from "@/components/section-heading";
import { TopProgress } from "@/components/top-progress";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/lib/i18n/navigation";

export function LoadingPatterns() {
  const [progress, setProgress] = useState(false);
  return (
    <section aria-label="Chargement" className="flex flex-col gap-3">
      <SectionHeading title="Chargement" />
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
        {(["card", "ink", "lime", "peach", "sky"] as const).map((tone) => (
          <Card key={tone} tone={tone === "card" ? "default" : tone === "ink" ? "primary" : tone}>
            <span>{tone}</span>
            <Skeleton tone={tone} className="h-16 w-full" />
            <Skeleton tone={tone} className="h-4 w-2/3 rounded-full" />
          </Card>
        ))}
      </div>
      <Card>
        <Link
          prefetch={false}
          href={{ pathname: "/dev/skeletons", query: { slow: "1" } }}
          className="underline"
        >
          Tester une route lente
        </Link>
        <Button variant="secondary" onClick={() => setProgress((value) => !value)}>
          {progress ? "Masquer la progression" : "Afficher la progression"}
        </Button>
        {progress ? <TopProgress /> : null}
        <div className="grid gap-3 md:grid-cols-2">
          <Button>
            <TicketIcon aria-hidden />
            S’inscrire en un clic
          </Button>
          <Button disabled aria-busy="true">
            <span aria-hidden className="flex gap-1">
              <span className="size-1 rounded-full bg-current motion-safe:animate-dot" />
              <span className="size-1 rounded-full bg-current [animation-delay:150ms] motion-safe:animate-dot" />
              <span className="size-1 rounded-full bg-current [animation-delay:300ms] motion-safe:animate-dot" />
            </span>
            Inscription…
          </Button>
          <Button className="bg-success text-success-foreground">
            <CheckIcon aria-hidden />
            Inscrit·e ! Voir ma carte
          </Button>
          <Button disabled>Complet</Button>
        </div>
      </Card>
    </section>
  );
}
